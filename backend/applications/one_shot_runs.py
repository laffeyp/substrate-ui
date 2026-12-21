# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The one-shot application runs: start one on a worker thread or to its end, start a composite of
two sessions, read a run's status from its record, say whether it is live, forget the old."""

from __future__ import annotations

import asyncio
import shutil
import tempfile
import threading
import time
import traceback
import uuid
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

from substrate import RUN_FINALISED, RunStatus, Runtime, describe_error, read_record

from topologies.session.session_management import state_folders
from backend.applications.builders import APP_BUILDERS, validate_topology_inputs
from backend.applications.pair_coding import COMPOSITE_APP_BUILDERS
from topologies.session.model_drivers.responders import Responders
from topologies.session.session_records import record_tail
from topologies.session.turn_execution.threads import QUIT_CALLER
from topologies.session.turn_execution.threads import QUIT_CAUSE
from topologies.session.turn_execution.threads import RunInFlight
from topologies.session.turn_execution.threads import stop_in_flight
from topologies.session.exceptions import BuilderFailedError
from topologies.session.exceptions import MissingInputError
from topologies.session.exceptions import NoBuilderError
from topologies.session.exceptions import SessionApplicationError
from topologies.session.exceptions import StoppingError
from topologies.session.exceptions import UnknownApplicationError
from topologies.session.exceptions import UnknownRunError
from topologies.session.turn_execution.runtime_setup import SESSION_PREDICATE_BUDGET_US

_LINGER_SECONDS = 3600.0


class StartReport(Protocol):
    def __call__(self, run_id: str, application: str, *, awaited: bool) -> None: ...


@dataclass(frozen=True)
class StartedRun:
    run_id: str
    record_root: Path
    status: str
    application: str
    final_seq: int | None


@dataclass(frozen=True)
class StartedComposite:
    application: str
    builder_session_id: str
    reviewer_session_id: str
    builder_record: str
    reviewer_record: str

    def answer(self) -> dict[str, Any]:
        return {
            "application": self.application,
            "builder_session_id": self.builder_session_id,
            "reviewer_session_id": self.reviewer_session_id,
            "builder_record": self.builder_record,
            "reviewer_record": self.reviewer_record,
        }


@dataclass(frozen=True)
class RunReport:
    run_id: str
    status: str
    record_root: Path
    elapsed_seconds: float
    output: Any

    def answer(self, application: str) -> dict[str, Any]:
        return {
            "run_id": self.run_id,
            "status": self.status,
            "record_root": str(self.record_root),
            "elapsed_seconds": self.elapsed_seconds,
            "application": application,
            **({"output": self.output} if self.output is not None else {}),
        }


def _with_defaults(spec: Any, inputs: dict[str, Any]) -> dict[str, Any]:
    resolved: dict[str, Any] = {}
    for field_name, field_spec in spec.inputs_schema.items():
        if field_name in inputs:
            resolved[field_name] = inputs[field_name]
        elif isinstance(field_spec, dict) and "default" in field_spec:
            resolved[field_name] = field_spec["default"]
    return resolved


class OneShotRuns:
    def __init__(
        self,
        applications: Callable[[], Mapping[str, Any]],
        responders: Responders,
        catalog: Callable[[], Any],
        on_fault: Callable[[str, BaseException, str], None],
        on_started: StartReport,
        on_finished: Callable[[str, str, str, int], None],
        refuse_while_stopping: Callable[[], None] | None = None,
    ) -> None:
        self._applications = applications
        self._responders = responders
        self._catalog = catalog
        self._on_fault = on_fault
        self._on_started = on_started
        self._on_finished = on_finished
        self._refuse_while_stopping = refuse_while_stopping
        self._runs: dict[str, dict[str, Any]] = {}

    def is_composite(self, name: str) -> bool:
        return self._spec(name).runs == "session_composite"

    def start(
        self,
        name: str,
        inputs: dict[str, Any],
        *,
        await_completion: bool,
        timeout_seconds: float | None = None,
    ) -> StartedRun:
        spec = self._spec(name)
        resolved = self._resolved(spec, inputs)
        builder = APP_BUILDERS.get(name)
        if builder is None:
            raise NoBuilderError(name)
        folder = Path(tempfile.mkdtemp(prefix=f"substrate-{name}-"))
        try:
            topology_factory = builder(self._responders, resolved, folder)
        except Exception as exc:
            shutil.rmtree(folder, ignore_errors=True)
            raise BuilderFailedError(describe_error(exc)) from exc
        run_id = f"s_topo_{uuid.uuid4().hex[:20]}"
        record_root = state_folders.runs_dir() / f"{run_id}.record"
        handle: dict[str, Any] = {
            "record_root": record_root,
            "started_at": time.time(),
            "application": name,
            "done": threading.Event(),
            **({"awaited": True} if await_completion else {}),
        }
        self.register(run_id, handle)
        try:
            self._refuse_if_stopping()
            record_root.mkdir(parents=True, exist_ok=True)
            self._forget_finished()
        except BaseException:
            handle["done"].set()
            self._runs.pop(run_id, None)
            shutil.rmtree(folder, ignore_errors=True)
            raise
        self._on_started(run_id, name, awaited=await_completion)
        if await_completion:
            return self._run_to_end(run_id, handle, name, topology_factory, folder, timeout_seconds)
        return self._run_in_background(run_id, handle, name, topology_factory, folder)

    def start_composite(self, name: str, inputs: dict[str, Any]) -> StartedComposite:
        self._refuse_if_stopping()
        spec = self._spec(name)
        resolved = self._resolved(spec, inputs)
        builder = COMPOSITE_APP_BUILDERS.get(name)
        if builder is None:
            raise NoBuilderError(name, composite=True)
        try:
            builder_manifest, reviewer_manifest = builder(self._catalog(), resolved)
        except Exception as exc:
            raise BuilderFailedError(describe_error(exc)) from exc
        return StartedComposite(
            application=name,
            builder_session_id=builder_manifest.session_id,
            reviewer_session_id=reviewer_manifest.session_id,
            builder_record=builder_manifest.record_root,
            reviewer_record=reviewer_manifest.record_root,
        )

    def status(self, run_id: str) -> RunReport:
        handle = self._runs.get(run_id)
        if handle is None or handle.get("awaited"):
            raise UnknownRunError(run_id)
        record_root = Path(handle["record_root"])
        status, ended, output = self._read_tail(record_root)
        if not ended and handle["done"].is_set():
            if "result_status" in handle:
                status = str(handle["result_status"])
            else:
                status = RunStatus.FAILED
                output = {
                    "error": handle.get("error", "the run ended without finalising its record")
                }
        return RunReport(
            run_id=run_id,
            status=status,
            record_root=record_root,
            elapsed_seconds=time.time() - float(handle["started_at"]),
            output=output,
        )

    def register(self, run_id: str, handle: dict[str, Any]) -> None:
        self._runs[run_id] = handle

    def is_live(self, run_id: str) -> bool:
        handle = self._runs.get(run_id)
        return handle is not None and not handle["done"].is_set()

    def in_flight(self) -> bool:
        return bool(self._unfinished())

    def stop_every_run(self, limit_seconds: float) -> None:
        stop_in_flight(
            self._unfinished,
            cause=QUIT_CAUSE,
            caller=QUIT_CALLER,
            grace_seconds=limit_seconds / 2,
        )

    def _unfinished(self) -> list[RunInFlight]:
        return [
            RunInFlight(
                handle.get("loop"), handle.get("task"), handle.get("runtime"), handle["done"]
            )
            for handle in list(self._runs.values())
            if not handle["done"].is_set()
        ]

    def _refuse_if_stopping(self) -> None:
        if self._refuse_while_stopping is not None:
            self._refuse_while_stopping()

    def _spec(self, name: str) -> Any:
        spec = self._applications().get(name)
        if spec is None:
            raise UnknownApplicationError(name)
        if spec.runs == "session":
            raise SessionApplicationError(name)
        return spec

    def _resolved(self, spec: Any, inputs: dict[str, Any]) -> dict[str, Any]:
        missing = validate_topology_inputs(spec, inputs)
        if missing:
            raise MissingInputError(missing)
        return _with_defaults(spec, inputs)

    def _run_to_end(
        self,
        run_id: str,
        handle: dict[str, Any],
        name: str,
        topology_factory: Any,
        folder: Path,
        timeout_seconds: float | None,
    ) -> StartedRun:
        box: dict[str, Any] = {}
        decision = threading.Lock()
        record_root = handle["record_root"]

        def work() -> None:
            failure: Exception | None = None
            try:
                result = self._execute(run_id, handle, record_root, topology_factory, name)
            except Exception as exc:  # noqa: BLE001
                failure = exc
            finally:
                self._runs.pop(run_id, None)
                shutil.rmtree(folder, ignore_errors=True)
            with decision:
                if failure is None:
                    box["result"] = result
                else:
                    box["error"] = failure
                abandoned = box.get("abandoned", False)
            if failure is None or isinstance(failure, StoppingError):
                return
            if abandoned:
                self._on_fault(run_id, failure, work.__name__)
            else:
                self._report_finished(run_id, name, RunStatus.FAILED, handle["started_at"])

        if timeout_seconds is None:
            work()
        else:
            worker = threading.Thread(target=work, daemon=True)
            worker.start()
            worker.join(timeout_seconds)
            with decision:
                if not box:
                    box["abandoned"] = True
                    raise TimeoutError("timed out")
        if "error" in box:
            raise box["error"]
        return StartedRun(
            run_id, record_root, box["result"].status, name, record_tail.tail_seq(record_root)
        )

    def _run_in_background(
        self,
        run_id: str,
        handle: dict[str, Any],
        name: str,
        topology_factory: Any,
        folder: Path,
    ) -> StartedRun:
        record_root = handle["record_root"]

        def _run_background() -> None:
            try:
                self._execute(run_id, handle, record_root, topology_factory, name)
            except StoppingError:
                pass
            except Exception as exc:  # noqa: BLE001 — background worker; the error is kept
                traceback.print_exc()
                self._on_fault(run_id, exc, _run_background.__name__)
            finally:
                shutil.rmtree(folder, ignore_errors=True)

        threading.Thread(target=_run_background, daemon=True).start()
        return StartedRun(run_id, record_root, "running", name, None)

    def _execute(
        self,
        run_id: str,
        handle: dict[str, Any],
        record_root: Path,
        topology_factory: Any,
        name: str,
    ) -> Any:
        try:
            runtime = Runtime(record_root, budget_us=SESSION_PREDICATE_BUDGET_US)
            handle["runtime"] = runtime
            result = asyncio.run(self._drive(handle, runtime, topology_factory, name))
            handle["result_status"] = result.status
            self._report_finished(run_id, name, result.status, handle["started_at"])
            return result
        except asyncio.CancelledError:
            handle["error"] = str(StoppingError())
            self._report_finished(run_id, name, RunStatus.INCOMPLETE, handle["started_at"])
            raise StoppingError from None
        except Exception as exc:
            handle["error"] = describe_error(exc)
            raise
        finally:
            handle["done"].set()

    def _report_finished(self, run_id: str, name: str, status: str, started_at: float) -> None:
        self._on_finished(run_id, name, status, int((time.time() - started_at) * 1000))

    @staticmethod
    async def _drive(
        handle: dict[str, Any], runtime: Runtime, topology_factory: Any, name: str
    ) -> Any:
        handle["loop"] = asyncio.get_running_loop()
        handle["task"] = asyncio.current_task()
        return await runtime.run(topology_factory, name=name)

    def _read_tail(self, record_root: Path) -> tuple[str, bool, Any]:
        if not record_root.exists():
            return "running", False, None
        try:
            envelopes = list(read_record(record_root, resolve_blobs=True))
        except Exception:  # noqa: BLE001 — the run is failed
            return RunStatus.FAILED, True, None
        if not envelopes or envelopes[-1].get("kind") != RUN_FINALISED:
            return "running", False, None
        ending = envelopes[-1].get("payload") or {}
        if ending.get("reason"):
            return RunStatus.FAILED, True, {"error": ending.get("error") or ending["reason"]}
        for envelope in reversed(envelopes):
            if not str(envelope.get("kind", "")).startswith("substrate."):
                return RunStatus.FINALISED, True, envelope.get("payload")
        return RunStatus.FINALISED, True, None

    def _forget_finished(self) -> None:
        now = time.time()
        for run_id, handle in list(self._runs.items()):
            if handle["done"].is_set() and now - handle["started_at"] > _LINGER_SECONDS:
                self._runs.pop(run_id, None)
