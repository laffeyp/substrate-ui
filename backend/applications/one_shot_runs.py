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
from typing import Any, NamedTuple, Protocol

from substrate import (
    RUN_FINALISED,
    RunResult,
    RunStatus,
    Runtime,
    Topology,
    describe_error,
    read_record,
)

from backend.applications.builders import APP_BUILDERS, validate_topology_inputs
from backend.applications.catalog import ApplicationRuns, ApplicationSpec
from backend.applications.pair_coding import COMPOSITE_APP_BUILDERS
from topologies.session.exceptions import (
    BuilderFailedError,
    MissingInputError,
    NoBuilderError,
    SessionApplicationError,
    StoppingError,
    UnknownApplicationError,
    UnknownRunError,
)
from topologies.session.model_drivers.responders import Responders
from topologies.session.session_management import state_folders
from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_records import record_tail
from topologies.session.turn_execution.runtime_setup import SESSION_PREDICATE_BUDGET_US
from topologies.session.turn_execution.threads import (
    QUIT_CALLER,
    QUIT_CAUSE,
    RunInFlight,
    stop_in_flight,
)

_LINGER_SECONDS = 3600.0
_RUNNING = "running"
_UNFINALISED = "the run ended without finalising its record"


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


class ApplicationRun:
    def __init__(
        self,
        run_id: str,
        application: str,
        record_root: Path,
        *,
        started_at: float,
        awaited: bool = False,
    ) -> None:
        self.run_id = run_id
        self.application = application
        self.record_root = record_root
        self.started_at = started_at
        self.awaited = awaited
        self.status: RunStatus | None = None
        self.error = _UNFINALISED
        self._done = threading.Event()
        self._loop: asyncio.AbstractEventLoop | None = None
        self._task: asyncio.Task[Any] | None = None
        self._runtime: Runtime | None = None

    def attach(self, runtime: Runtime) -> None:
        self._runtime = runtime

    def enter(self, loop: asyncio.AbstractEventLoop, task: asyncio.Task[Any] | None) -> None:
        self._loop = loop
        self._task = task

    def finish(self, status: RunStatus) -> None:
        self.status = status

    def fail(self, error: str) -> None:
        self.error = error

    def close(self) -> None:
        self._done.set()

    def is_live(self) -> bool:
        return not self._done.is_set()

    def in_flight(self) -> RunInFlight:
        return RunInFlight(self._loop, self._task, self._runtime, self._done)


class _AwaitedOutcome:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._outcome: RunResult | Exception | None = None
        self._caller_left = False

    def settle(self, outcome: RunResult | Exception) -> bool:
        with self._lock:
            self._outcome = outcome
            return self._caller_left

    def take(self) -> RunResult:
        with self._lock:
            outcome = self._outcome
            if outcome is None:
                self._caller_left = True
                raise TimeoutError("timed out")
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


class _RecordEnd(NamedTuple):
    status: str
    is_final: bool
    output: Any


def _record_end(record_root: Path) -> _RecordEnd:
    if not record_root.exists():
        return _RecordEnd(_RUNNING, False, None)
    try:
        envelopes = list(read_record(record_root, resolve_blobs=True))
    except Exception:  # noqa: BLE001 — a record that cannot be read is a failed run
        return _RecordEnd(RunStatus.FAILED, True, None)
    if not envelopes or envelopes[-1].get("kind") != RUN_FINALISED:
        return _RecordEnd(_RUNNING, False, None)
    ending = envelopes[-1].get("payload") or {}
    if ending.get("reason"):
        error = {"error": ending["error"] if "error" in ending else ending["reason"]}
        return _RecordEnd(RunStatus.FAILED, True, error)
    return _RecordEnd(RunStatus.FINALISED, True, _last_output(envelopes))


def _last_output(envelopes: list[dict[str, Any]]) -> Any:  # noqa: ANN401 — any event's payload
    for envelope in reversed(envelopes):
        if not str(envelope.get("kind", "")).startswith("substrate."):
            return envelope.get("payload")
    return None


def _with_defaults(spec: ApplicationSpec, inputs: dict[str, Any]) -> dict[str, Any]:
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
        applications: Callable[[], Mapping[str, ApplicationSpec]],
        responders: Responders,
        catalog: Callable[[], SessionCatalog],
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
        self._runs: dict[str, ApplicationRun] = {}

    def is_composite(self, name: str) -> bool:
        return self._spec(name).runs is ApplicationRuns.SESSION_COMPOSITE

    def start(
        self,
        name: str,
        inputs: dict[str, Any],
        *,
        await_completion: bool,
        timeout_seconds: float | None = None,
    ) -> StartedRun:
        resolved = self._resolved(self._spec(name), inputs)
        if name not in APP_BUILDERS:
            raise NoBuilderError(name)
        folder = Path(tempfile.mkdtemp(prefix=f"substrate-{name}-"))
        topology = self._build(name, resolved, folder)
        run = self._admit(name, folder, awaited=await_completion)
        self._on_started(run.run_id, name, awaited=await_completion)
        if await_completion:
            return self._run_to_end(run, topology, folder, timeout_seconds)
        return self._run_in_background(run, topology, folder)

    def start_composite(self, name: str, inputs: dict[str, Any]) -> StartedComposite:
        self._refuse_if_stopping()
        resolved = self._resolved(self._spec(name), inputs)
        builder = COMPOSITE_APP_BUILDERS.get(name)
        if builder is None:
            raise NoBuilderError(name, composite=True)
        try:
            builder_manifest, reviewer_manifest = builder(self._catalog(), resolved)
        except Exception as error:
            raise BuilderFailedError(describe_error(error)) from error
        return StartedComposite(
            application=name,
            builder_session_id=builder_manifest.session_id,
            reviewer_session_id=reviewer_manifest.session_id,
            builder_record=builder_manifest.record_root,
            reviewer_record=reviewer_manifest.record_root,
        )

    def status(self, run_id: str) -> RunReport:
        run = self._runs.get(run_id)
        if run is None or run.awaited:
            raise UnknownRunError(run_id)
        status, is_final, output = _record_end(run.record_root)
        if not is_final and not run.is_live():
            if run.status is not None:
                status = run.status
            else:
                status, output = RunStatus.FAILED, {"error": run.error}
        return RunReport(
            run_id=run_id,
            status=status,
            record_root=run.record_root,
            elapsed_seconds=time.time() - run.started_at,
            output=output,
        )

    def register(self, run: ApplicationRun) -> None:
        self._runs[run.run_id] = run

    def is_live(self, run_id: str) -> bool:
        run = self._runs.get(run_id)
        return run is not None and run.is_live()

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
        return [run.in_flight() for run in list(self._runs.values()) if run.is_live()]

    def _refuse_if_stopping(self) -> None:
        if self._refuse_while_stopping is not None:
            self._refuse_while_stopping()

    def _spec(self, name: str) -> ApplicationSpec:
        spec = self._applications().get(name)
        if spec is None:
            raise UnknownApplicationError(name)
        if spec.runs is ApplicationRuns.SESSION:
            raise SessionApplicationError(name)
        return spec

    def _resolved(self, spec: ApplicationSpec, inputs: dict[str, Any]) -> dict[str, Any]:
        missing = validate_topology_inputs(spec, inputs)
        if missing:
            raise MissingInputError(missing)
        return _with_defaults(spec, inputs)

    def _build(self, name: str, inputs: dict[str, Any], folder: Path) -> Topology:
        try:
            return APP_BUILDERS[name](self._responders, inputs, folder)
        except Exception as error:
            shutil.rmtree(folder, ignore_errors=True)
            raise BuilderFailedError(describe_error(error)) from error

    def _admit(self, name: str, folder: Path, *, awaited: bool) -> ApplicationRun:
        run_id = f"s_topo_{uuid.uuid4().hex[:20]}"
        record_root = state_folders.runs_dir() / f"{run_id}.record"
        run = ApplicationRun(run_id, name, record_root, started_at=time.time(), awaited=awaited)
        self.register(run)
        try:
            self._refuse_if_stopping()
            record_root.mkdir(parents=True, exist_ok=True)
            self._forget_finished()
        except BaseException:
            run.close()
            self._runs.pop(run_id, None)
            shutil.rmtree(folder, ignore_errors=True)
            raise
        return run

    def _run_to_end(
        self,
        run: ApplicationRun,
        topology: Topology,
        folder: Path,
        timeout_seconds: float | None,
    ) -> StartedRun:
        awaited = _AwaitedOutcome()

        def work() -> None:
            outcome: RunResult | Exception
            try:
                outcome = self._execute(run, topology)
            except Exception as error:  # noqa: BLE001 — the caller or the fault callback is told
                outcome = error
            finally:
                self._runs.pop(run.run_id, None)
                shutil.rmtree(folder, ignore_errors=True)
            caller_left = awaited.settle(outcome)
            if not isinstance(outcome, Exception) or isinstance(outcome, StoppingError):
                return
            if caller_left:
                self._on_fault(run.run_id, outcome, work.__name__)
            else:
                self._report_finished(run, RunStatus.FAILED)

        if timeout_seconds is None:
            work()
        else:
            worker = threading.Thread(target=work, daemon=True)
            worker.start()
            worker.join(timeout_seconds)
        status = awaited.take().status
        final_seq = record_tail.tail_seq(run.record_root)
        return StartedRun(run.run_id, run.record_root, status, run.application, final_seq)

    def _run_in_background(
        self, run: ApplicationRun, topology: Topology, folder: Path
    ) -> StartedRun:
        def _run_background() -> None:
            try:
                self._execute(run, topology)
            except StoppingError:
                return
            except Exception as error:  # noqa: BLE001 — nobody waits; the fault callback is told
                traceback.print_exc()
                self._on_fault(run.run_id, error, _run_background.__name__)
            finally:
                shutil.rmtree(folder, ignore_errors=True)

        threading.Thread(target=_run_background, daemon=True).start()
        return StartedRun(run.run_id, run.record_root, _RUNNING, run.application, None)

    def _execute(self, run: ApplicationRun, topology: Topology) -> RunResult:
        try:
            runtime = Runtime(run.record_root, budget_us=SESSION_PREDICATE_BUDGET_US)
            run.attach(runtime)
            result = asyncio.run(self._drive(run, runtime, topology))
            run.finish(result.status)
            self._report_finished(run, result.status)
            return result
        except asyncio.CancelledError:
            run.fail(str(StoppingError()))
            self._report_finished(run, RunStatus.INCOMPLETE)
            raise StoppingError from None
        except Exception as error:
            run.fail(describe_error(error))
            raise
        finally:
            run.close()

    def _report_finished(self, run: ApplicationRun, status: RunStatus) -> None:
        elapsed_ms = int((time.time() - run.started_at) * 1000)
        self._on_finished(run.run_id, run.application, status, elapsed_ms)

    @staticmethod
    async def _drive(run: ApplicationRun, runtime: Runtime, topology: Topology) -> RunResult:
        run.enter(asyncio.get_running_loop(), asyncio.current_task())
        return await runtime.run(topology, name=run.application)

    def _forget_finished(self) -> None:
        now = time.time()
        for run_id, run in list(self._runs.items()):
            if not run.is_live() and now - run.started_at > _LINGER_SECONDS:
                self._runs.pop(run_id, None)
