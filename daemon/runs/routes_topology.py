# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Topology runs: launching one, reading its status, and a composite of two sessions."""

from __future__ import annotations

import asyncio
import shutil
import tempfile
import threading
import time
import traceback
import uuid
from pathlib import Path
from typing import Any

from signals_gen import Signal
from substrate_boundary import api
from daemon import paths
from daemon.exchange import Exchange
from daemon.record_io import tail_seq
from daemon.runs.applications import (
    APP_BUILDERS,
    COMPOSITE_APP_BUILDERS,
    forget_finished_topology_runs,
    validate_topology_inputs,
)
from daemon.trace import TRACE, fault_where


def _topology_run(h: Exchange, application_name: str) -> None:
    """POST /api/topology/<name>/run, body `{inputs: {...}, await_completion?: bool}`.

    Reads the manifest from `app.applications`, resolves `<role>_model` strings through
    `daemon_driver_resolver`, and hands the inputs to the `APP_BUILDERS` entry. `runs =
    "session"` answers 400 pointing at POST /api/session; `runs = "session_composite"` goes to
    `_topology_run_composite`.

    `await_completion` true (default) blocks and answers `{run_id, record_root, status,
    final_seq, application}`, `status` being the run's own. False starts a worker thread and
    answers `{run_id, record_root, status: "running", application}`; the status endpoint then
    polls the record.
    """
    spec = h.app.applications.get(application_name)
    if spec is None:
        h.error(404, f"unknown application {application_name!r}")
        return
    if spec.runs == "session":
        h.error(
            400,
            f"application {application_name!r} has runs='session'; open it via "
            "POST /api/session (session-shape apps do not dispatch through /run)",
        )
        return
    if spec.runs == "session_composite":
        _topology_run_composite(h, application_name, spec)
        return
    try:
        body = h.read_json_body()
    except ValueError as exc:
        h.error(400, str(exc))
        return
    inputs = body.get("inputs", {})
    if not isinstance(inputs, dict):
        h.error(400, "`inputs` must be an object")
        return
    missing = validate_topology_inputs(spec, inputs)
    if missing:
        h.error(400, missing)
        return
    # Fill defaults from the manifest schema, so builders find every field present.
    resolved: dict[str, Any] = {}
    for field_name, field_spec in spec.inputs_schema.items():
        if field_name in inputs:
            resolved[field_name] = inputs[field_name]
        elif isinstance(field_spec, dict) and "default" in field_spec:
            resolved[field_name] = field_spec["default"]

    builder = APP_BUILDERS.get(application_name)
    if builder is None:
        h.error(
            501,
            f"application {application_name!r} has no dispatch builder in "
            "APP_BUILDERS; the manifest parses but no runner is wired",
        )
        return
    # The folder a CLI role runs in; without one it runs in the server's directory (the kernel
    # repo or the app bundle) and reads that as its project.
    folder = Path(tempfile.mkdtemp(prefix=f"substrate-{application_name}-"))
    try:
        topology_factory = builder(h.app, resolved, folder)
    except Exception as exc:  # noqa: BLE001 — any builder error answers 400
        shutil.rmtree(folder, ignore_errors=True)
        h.error(400, api.describe_error(exc))
        return

    run_id = f"s_topo_{uuid.uuid4().hex[:20]}"
    # `<run_id>.record`, like every run under runs/: /api/records lists it, it is served by
    # name, and /api/runs/clear prunes it.
    record_root = paths.runs_dir() / f"{run_id}.record"
    record_root.mkdir(parents=True, exist_ok=True)
    forget_finished_topology_runs(h.app)
    await_completion = body.get("await_completion", True)
    started_at = time.time()

    if await_completion:
        try:
            result = asyncio.run(
                api.Runtime(record_root).run(topology_factory, name=application_name)
            )
        except Exception as exc:  # noqa: BLE001 — any run failure answers 500 naming the class
            h.fault(exc)
            return
        finally:
            shutil.rmtree(folder, ignore_errors=True)
        final_seq = tail_seq(record_root)
        h.json(
            {
                "run_id": run_id,
                "record_root": str(record_root),
                # The run's own outcome: a paused or failed run is not "finalised".
                "status": result.status,
                "final_seq": final_seq,
                "application": application_name,
            }
        )
        return

    # The status endpoint polls the record while this thread runs.
    run_handle: dict[str, Any] = {}

    def _run_background() -> None:
        try:
            result = asyncio.run(
                api.Runtime(record_root).run(topology_factory, name=application_name)
            )
            run_handle["result_status"] = result.status
        except Exception as exc:  # noqa: BLE001 — background worker; the error is kept
            traceback.print_exc()
            TRACE.emit(
                Signal.RUN_FAULTED,
                {
                    "run_id": run_id,
                    "error_type": type(exc).__name__,
                    "where": fault_where(exc),
                },
            )
            # A run that raised left no RunFinalised, so the status poll would read "running"
            # forever. The error is kept for it to report.
            run_handle["error"] = api.describe_error(exc)
        finally:
            shutil.rmtree(folder, ignore_errors=True)

    thread = threading.Thread(target=_run_background, daemon=True)
    run_handle.update(
        {
            "record_root": record_root,
            "thread": thread,
            "started_at": started_at,
            "application": application_name,
        }
    )
    h.app.topology_runs[run_id] = run_handle
    thread.start()
    h.json(
        {
            "run_id": run_id,
            "record_root": str(record_root),
            "status": "running",
            "application": application_name,
        }
    )


def _topology_status(h: Exchange, application_name: str, run_id: str) -> None:
    """GET /api/topology/<name>/status?run_id=<id>:
    `{run_id, status, record_root, elapsed_seconds, output?, application}`.

    Status comes from the record's tail by the rules `_scan_record_status` uses at boot:
    RunFinalised is finalised, an unreadable record (a gap or CRC failure) is failed, an
    empty or unfinished record is running. A worker thread that ended without finalising the
    record is failed. An unknown run_id is 404; the lookup is by run_id, and the name in the
    URL is not used.
    """
    handle = h.app.topology_runs.get(run_id)
    if handle is None:
        h.error(
            404,
            f"unknown run_id {run_id!r} (started via await_completion=false?)",
        )
        return
    record_root = Path(handle["record_root"])
    elapsed_seconds = time.time() - float(handle["started_at"])
    status = "running"
    ended = False  # the record shows how the run ended (finalised, or torn and so failed)
    output: Any = None
    if record_root.exists():
        try:
            envelopes = list(
                api.read_record(record_root, resolve_blobs=True)
            )  # blobs resolved: the output is returned
        except Exception:  # noqa: BLE001 — the run is failed
            # read_record skips a half-written last frame; what raises is a gap or CRC failure.
            envelopes = []
            status = api.RunStatus.FAILED
            ended = True
        else:
            if envelopes and envelopes[-1].get("kind") == api.RUN_FINALISED:
                status = api.RunStatus.FINALISED
                ended = True
                # The payload of the application's terminal envelope (Solved / Verdict /
                # Synthesis) is the output: the last envelope whose kind is not `substrate.*`.
                for env in reversed(envelopes):
                    kind = str(env.get("kind", ""))
                    if kind.startswith("substrate."):
                        continue
                    output = env.get("payload")
                    break
    # The worker thread ended and the record never finalised (or never appeared): the run
    # failed.
    thread = handle.get("thread")
    if not ended and thread is not None and not thread.is_alive():
        if "result_status" in handle:  # it returned: paused, finalised or failed, as the run says
            status = str(handle["result_status"])
        else:
            status = api.RunStatus.FAILED
            output = {"error": handle.get("error", "the run ended without finalising its record")}
    h.json(
        {
            "run_id": run_id,
            "status": status,
            "record_root": str(record_root),
            "elapsed_seconds": elapsed_seconds,
            "application": application_name,
            **({"output": output} if output is not None else {}),
        }
    )


def _topology_run_composite(h: Exchange, application_name: str, spec: Any) -> None:
    """Dispatch a `runs = "session_composite"` app.

    Reads the manifest inputs as `_topology_run` does and hands them to the factory in
    `COMPOSITE_APP_BUILDERS` keyed on the app name. Returns the two registered session_ids
    and record roots; the caller drives turns through POST /api/session/<id>/turn on either
    session.
    """
    try:
        body = h.read_json_body()
    except ValueError as exc:
        h.error(400, str(exc))
        return
    inputs = body.get("inputs", {})
    if not isinstance(inputs, dict):
        h.error(400, "`inputs` must be an object")
        return
    missing = validate_topology_inputs(spec, inputs)
    if missing:
        h.error(400, missing)
        return
    resolved: dict[str, Any] = {}
    for field_name, field_spec in spec.inputs_schema.items():
        if field_name in inputs:
            resolved[field_name] = inputs[field_name]
        elif isinstance(field_spec, dict) and "default" in field_spec:
            resolved[field_name] = field_spec["default"]

    builder = COMPOSITE_APP_BUILDERS.get(application_name)
    if builder is None:
        h.error(
            501,
            f"composite application {application_name!r} has no builder in COMPOSITE_APP_BUILDERS",
        )
        return
    try:
        builder_manifest, reviewer_manifest = builder(h.app.registry, resolved)
    except Exception as exc:  # noqa: BLE001 — any builder error answers 400
        h.error(400, api.describe_error(exc))
        return
    h.json(
        {
            "application": application_name,
            "builder_session_id": builder_manifest.session_id,
            "reviewer_session_id": reviewer_manifest.session_id,
            "builder_record": builder_manifest.record_root,
            "reviewer_record": reviewer_manifest.record_root,
        }
    )
