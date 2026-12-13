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
from daemon.exchange import Exchange
from daemon.record_io import tail_seq
from daemon.trace import TRACE, fault_where
from orchestration import state_folders
from orchestration.applications.builders import APP_BUILDERS, validate_topology_inputs
from orchestration.applications.pair_coding import COMPOSITE_APP_BUILDERS


def topology_run(h: Exchange, application_name: str) -> None:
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
    folder = Path(tempfile.mkdtemp(prefix=f"substrate-{application_name}-"))
    try:
        topology_factory = builder(h.app.responders, resolved, folder)
    except Exception as exc:  # noqa: BLE001 — any builder error answers 400
        shutil.rmtree(folder, ignore_errors=True)
        h.error(400, api.describe_error(exc))
        return

    run_id = f"s_topo_{uuid.uuid4().hex[:20]}"
    record_root = state_folders.runs_dir() / f"{run_id}.record"
    record_root.mkdir(parents=True, exist_ok=True)
    h.app.one_shot_runs.forget_finished()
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
                "status": result.status,
                "final_seq": final_seq,
                "application": application_name,
            }
        )
        return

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
    h.app.one_shot_runs.register(run_id, run_handle)
    thread.start()
    h.json(
        {
            "run_id": run_id,
            "record_root": str(record_root),
            "status": "running",
            "application": application_name,
        }
    )


def topology_status(h: Exchange, application_name: str, run_id: str) -> None:
    handle = h.app.one_shot_runs.get(run_id)
    if handle is None:
        h.error(
            404,
            f"unknown run_id {run_id!r} (started via await_completion=false?)",
        )
        return
    record_root = Path(handle["record_root"])
    elapsed_seconds = time.time() - float(handle["started_at"])
    status = "running"
    ended = False
    output: Any = None
    if record_root.exists():
        try:
            envelopes = list(api.read_record(record_root, resolve_blobs=True))
        except Exception:  # noqa: BLE001 — the run is failed
            envelopes = []
            status = api.RunStatus.FAILED
            ended = True
        else:
            if envelopes and envelopes[-1].get("kind") == api.RUN_FINALISED:
                status = api.RunStatus.FINALISED
                ended = True
                for env in reversed(envelopes):
                    kind = str(env.get("kind", ""))
                    if kind.startswith("substrate."):
                        continue
                    output = env.get("payload")
                    break
    thread = handle.get("thread")
    if not ended and thread is not None and not thread.is_alive():
        if "result_status" in handle:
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
        sessions = h.app.sessions
        builder_manifest, reviewer_manifest = builder(
            None if sessions is None else sessions.catalog, resolved
        )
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
