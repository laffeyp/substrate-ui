# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The caller's hold on its runs.

A run started by a session belongs to that session. `RunTable.start` runs it on its own event loop
in a worker thread and returns at once. When the run is started from inside the caller's tool, the
caller's input Producer writes its `TopologyRunStarted` then, with the seq of the `ToolCall` that
started it. When the run ends, the caller's next model step writes `TopologyRunEnded` and tells the
model once, as it does for a background command (`BackgroundTaskEnded`). The caller can stop a run:
its session is asked to end, and ends with reason `caller_stop`. Ending the caller stops all of its
runs.

The caller also steps through a run's events from a seq, and replays it (the kernel's level-2 check
of every recorded decision). The caller's model reaches these through the `run` tool, in
`run_tool.py`; the app reads `listing`.
"""

from __future__ import annotations

import asyncio
import threading
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import msgspec

from substrate import Initial, Runtime, Topology, describe_error, read_record, replay
from substrate_tools.tool import ToolContext
from topologies.session.turn_execution.runtime_setup import SESSION_PREDICATE_BUDGET_US
from topologies.session.session_inputs.input_producer import SESSION_INPUT
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.turn_execution.threads import QUIT_CALLER
from topologies.session.turn_execution.threads import QUIT_CAUSE
from topologies.session.turn_execution.threads import RunInFlight
from topologies.session.turn_execution.threads import stop_in_flight
from topologies.session.turn_execution.threads import wait_all_set
from topologies.session.events import ReportWritten
from topologies.session.events import SessionEnded
from topologies.session.events import SessionEndRequested
from topologies.session.events import ToolCall
from topologies.session.events import TopologyRunEnded
from topologies.session.events import TopologyRunStarted
from topologies.session.events import RunSession
from topologies.session.session_vocabulary.kinds import RunOutcome
from topologies.session.session_vocabulary.kinds import SessionEndReason


@dataclass
class HeldRun:
    parent: ParentLink
    run_id: str
    topology: str
    sessions: list[RunSession]
    record_root: Path
    factory: Topology
    loop: asyncio.AbstractEventLoop | None = None
    runtime: Any = None
    task: asyncio.Task[Any] | None = None
    done: threading.Event = field(default_factory=threading.Event)
    error: str = ""
    reported: bool = False


def _caller_call_seq(ctx: ToolContext | None) -> tuple[Any, int] | None:
    if ctx is None or ctx.runtime is None or ctx.record_root is None:
        return None
    call_id = ctx.call_id
    root = Path(ctx.record_root)
    runtime = ctx.runtime
    seq = -1
    for env in read_record(root):
        if (
            env.get("kind") == ToolCall.__name__
            and (env.get("payload") or {}).get("call_id") == call_id
        ):
            seq = int(env["seq"])
    return runtime, seq


class RunTable:
    def __init__(self, refuse_while_stopping: Callable[[], None] | None = None) -> None:
        self._refuse_while_stopping = refuse_while_stopping
        self._runs: dict[ParentLink, dict[str, HeldRun]] = {}
        self._lock = threading.Lock()

    def start(
        self,
        parent: ParentLink,
        run_id: str,
        topology: str,
        sessions: list[RunSession],
        factory: Topology,
        record_root: Path,
        ctx: ToolContext | None = None,
    ) -> HeldRun:
        held = HeldRun(
            parent=parent,
            run_id=run_id,
            topology=topology,
            sessions=sessions,
            record_root=Path(record_root),
            factory=factory,
        )
        with self._lock:
            runs = self._runs.setdefault(parent, {})
            if run_id in runs:
                raise ValueError(f"session {parent.session_id!r} already holds a run {run_id!r}")
            runs[run_id] = held
        self._refuse_or_leave(held)
        self._run_on_thread(held, lambda runtime: runtime.run(factory, name=topology))
        caller = _caller_call_seq(ctx)
        if caller is not None:
            runtime, call_seq = caller
            started = TopologyRunStarted(
                run_id=run_id, topology=topology, call_seq=call_seq, sessions=sessions
            )
            runtime.loop.call_soon_threadsafe(
                runtime.start_producer, Initial(SESSION_INPUT, started)
            )
        return held

    def _refuse_or_leave(self, held: HeldRun) -> None:
        if self._refuse_while_stopping is None:
            return
        try:
            self._refuse_while_stopping()
        except BaseException:
            held.done.set()
            with self._lock:
                self._runs[held.parent].pop(held.run_id, None)
            raise

    @staticmethod
    def _run_on_thread(held: HeldRun, body: Callable[[Any], Any]) -> None:
        ready = threading.Event()
        held.done.clear()

        def worker() -> None:
            loop = asyncio.new_event_loop()
            asyncio.set_event_loop(loop)
            runtime = Runtime(held.record_root, budget_us=SESSION_PREDICATE_BUDGET_US)
            task = loop.create_task(body(runtime))
            held.loop, held.runtime, held.task = loop, runtime, task
            ready.set()
            try:
                loop.run_until_complete(task)
            except BaseException as exc:  # noqa: BLE001 — carried to the caller as the run's failure
                held.error = describe_error(exc)
            finally:
                loop.close()
                held.done.set()

        threading.Thread(target=worker, name=f"run-{held.run_id}", daemon=True).start()
        ready.wait(5.0)

    def _get(self, parent: ParentLink, run_id: str) -> HeldRun:
        with self._lock:
            held = self._runs.get(parent, {}).get(run_id)
        if held is None:
            raise KeyError(f"session {parent.session_id!r} holds no run {run_id!r}")
        return held

    def running(self, parent: ParentLink, run_id: str) -> bool:
        return not self._get(parent, run_id).done.is_set()

    def stop(self, parent: ParentLink, run_id: str) -> None:
        self._ask_to_end(self._get(parent, run_id))

    @staticmethod
    def _ask_to_end(held: HeldRun) -> None:
        if held.done.is_set() or held.loop is None or held.loop.is_closed():
            return
        request = SessionEndRequested(
            session_id=held.sessions[0].session_id, source=SessionEndReason.CALLER_STOP
        )
        try:
            held.loop.call_soon_threadsafe(
                held.runtime.start_producer, Initial(SESSION_INPUT, request)
            )
        except RuntimeError:
            pass

    def events(
        self, parent: ParentLink, run_id: str, from_seq: int = 0, limit: int = 50
    ) -> list[dict[str, Any]]:
        held = self._get(parent, run_id)
        out: list[dict[str, Any]] = []
        for env in read_record(held.record_root, resolve_blobs=True):
            if int(env["seq"]) < from_seq:
                continue
            out.append({"seq": env["seq"], "kind": env["kind"], "payload": env.get("payload")})
            if len(out) >= limit:
                break
        return out

    def replay(self, parent: ParentLink, run_id: str) -> dict[str, Any]:
        held = self._get(parent, run_id)
        result = replay(held.record_root, "2")
        return {
            "frame_count": result.frame_count,
            "complete": result.complete,
            "decisions_verified": result.decisions_verified,
            "mismatches": [m.seq for m in result.mismatches],
        }

    def stop_runs_of(self, parent: ParentLink) -> int:
        with self._lock:
            runs = list(self._runs.get(parent, {}).values())
        stopped = 0
        for held in runs:
            if not held.done.is_set():
                self._ask_to_end(held)
                stopped += 1
        return stopped

    def in_flight(self) -> bool:
        return bool(self._unfinished())

    def stop_every_run(self, limit_seconds: float) -> None:
        flying = self._unfinished()
        for held in flying:
            self._ask_to_end(held)
        if wait_all_set([held.done for held in flying], limit_seconds / 2):
            return
        stop_in_flight(
            lambda: [
                RunInFlight(held.loop, held.task, held.runtime, held.done)
                for held in self._unfinished()
            ],
            cause=QUIT_CAUSE,
            caller=QUIT_CALLER,
            grace_seconds=limit_seconds / 4,
        )

    def _unfinished(self) -> list[HeldRun]:
        with self._lock:
            return [
                held
                for runs in self._runs.values()
                for held in runs.values()
                if not held.done.is_set()
            ]

    def listing(self, parent: ParentLink) -> list[dict[str, Any]]:
        with self._lock:
            runs = list(self._runs.get(parent, {}).values())
        out: list[dict[str, Any]] = []
        for held in runs:
            ended = held.done.is_set()
            out.append(
                {
                    "run_id": held.run_id,
                    "topology": held.topology,
                    "sessions": [msgspec.to_builtins(s) for s in held.sessions],
                    "running": not held.done.is_set(),
                    "outcome": self._ended(held).outcome.value if ended else None,
                }
            )
        return out

    def drain_ended(self, parent: ParentLink) -> list[TopologyRunEnded]:
        with self._lock:
            runs = list(self._runs.get(parent, {}).values())
        out: list[TopologyRunEnded] = []
        for held in runs:
            if held.reported or not held.done.is_set():
                continue
            held.reported = True
            out.append(self._ended(held))
        return out

    def _ended(self, held: HeldRun) -> TopologyRunEnded:
        report: ReportWritten | None = None
        report_seq: int | None = None
        stopped = False
        try:
            events = list(read_record(held.record_root, resolve_blobs=True))
        except Exception:  # noqa: BLE001 — an unreadable record is a failed run, said so below
            events = []
        for env in events:
            if env.get("kind") == ReportWritten.__name__:
                report = msgspec.convert(env["payload"], ReportWritten)
                report_seq = int(env["seq"])
            elif (
                env.get("kind") == SessionEnded.__name__
                and (env.get("payload") or {}).get("reason") == SessionEndReason.CALLER_STOP
            ):
                stopped = True
        if report is not None:
            outcome = report.outcome
        elif stopped:
            outcome = RunOutcome.STOPPED
        else:
            outcome = RunOutcome.FAILED
        return TopologyRunEnded(
            run_id=held.run_id,
            topology=held.topology,
            outcome=outcome,
            report_seq=report_seq,
            report=report,
        )


__all__ = [
    "HeldRun",
    "RunTable",
]
