# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A turn on a session: first turn or later, the torn-record refusal, the status flips and the
topology factory."""

from __future__ import annotations

import asyncio
from collections.abc import Callable, Coroutine, Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from substrate import (
    CRCMismatchError,
    Initial,
    RecordGapError,
    RunResult,
    RunStatus,
    Runtime,
    Topology,
)
from topologies.session.session_inputs.input_producer import SESSION_INPUT
from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_management.session_catalog.end_callbacks import EndCallbacks
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from topologies.session.session_management.session_catalog.record_status import RecordState
from topologies.session.session_management.session_catalog.record_status import record_state
from topologies.session.session_management.session_catalog.record_status import scan_record_status
from topologies.session.turn_execution import threads
from topologies.session.turn_execution.exceptions import (
    FreshSessionRequiresUserMessageError,
    SessionBusyError,
    SessionEndedMidTurnError,
    TornRecordOnResumeError,
)
from topologies.session.turn_execution.handles import RunningTurns
from topologies.session.turn_execution.handles import TurnHandle
from topologies.session.turn_execution.handles import record_root_key
from topologies.session.turn_execution.queue import TurnQueue
from topologies.session.events import SessionEndRequested
from topologies.session.events import UserMessage
from topologies.session.session_vocabulary.kinds import CONTINUED_SLASH_SOURCE

STATUS_AFTER_A_RUN = {
    RunStatus.FINALISED: SessionStatus.ENDED,
    RunStatus.FAILED: SessionStatus.INTERRUPTED,
}

type TurnEvent = UserMessage | SessionEndRequested
type TurnEventBuilder = Callable[[SessionManifest, Path], TurnEvent]
type SessionTopologyFactory = Callable[[SessionManifest, UserMessage | None], Topology]


def refuse_torn_record(
    catalog: SessionCatalog, session_id: str, record_root: Path, cause: BaseException
) -> TornRecordOnResumeError:
    catalog.update(session_id, status=SessionStatus.INTERRUPTED)
    return TornRecordOnResumeError(session_id, record_root, cause)


def _first_message(session_id: str, event: TurnEvent) -> UserMessage:
    if not isinstance(event, UserMessage):
        raise FreshSessionRequiresUserMessageError(
            f"session {session_id!r} has no record yet; the first-turn "
            f"resume event must be a UserMessage (got "
            f"{type(event).__name__!r})"
        )
    return event


def _run(topology: Topology) -> Callable[[Runtime], Coroutine[Any, Any, RunResult]]:
    return lambda runtime: runtime.run(topology, name="session")


def _resume(
    topology: Topology, event: TurnEvent
) -> Callable[[Runtime], Coroutine[Any, Any, RunResult]]:
    return lambda runtime: runtime.resume_with(topology, Initial(SESSION_INPUT, event))


class TurnDispatcher:
    def __init__(
        self,
        *,
        catalog: SessionCatalog,
        end_callbacks: EndCallbacks,
        running_turns: RunningTurns,
        turn_queue: TurnQueue,
        session_topology_factory: SessionTopologyFactory | None,
        on_pending_interrupt: Callable[[str, Runtime, asyncio.AbstractEventLoop, str], object],
        refuse_while_stopping: Callable[[], None] | None = None,
    ) -> None:
        self._catalog = catalog
        self._end_callbacks = end_callbacks
        self._running_turns = running_turns
        self._turn_queue = turn_queue
        self._session_topology_factory = session_topology_factory
        self._on_pending_interrupt = on_pending_interrupt
        self._refuse_while_stopping = refuse_while_stopping

    def turn_sync(
        self,
        session_id: str,
        resume_event: TurnEvent | None = None,
        *,
        timeout_seconds: float | None = None,
        resume_event_builder: TurnEventBuilder | None = None,
        lock_timeout_seconds: float | None = None,
    ) -> tuple[SessionManifest, Path]:
        topology_of = self._session_topology_factory
        if topology_of is None:
            raise RuntimeError(
                "TurnDispatcher.turn_sync: no session_topology_factory was injected at "
                "construction. Daemon (substrate-ui/server.py) supplies one at boot; "
                "tests must pass one to Sessions(...) explicitly."
            )
        if self._catalog.get(session_id) is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        with self._turn_lock(session_id, lock_timeout_seconds):
            manifest = self._manifest_under_the_lock(session_id)
            self._refuse_unless_ending(resume_event)
            record_root = Path(manifest.record_root)
            event = self._event_of(manifest, record_root, resume_event, resume_event_builder)
            if self._is_fresh(session_id, record_root):
                start, verb = _run(topology_of(manifest, _first_message(session_id, event))), "run"
            else:
                start, verb = _resume(topology_of(manifest, None), event), "resume"
            status = self._run_turn(session_id, record_root, start, verb, timeout_seconds)
            return self._settle(session_id, event, status), record_root

    @contextmanager
    def _turn_lock(self, session_id: str, timeout_seconds: float | None) -> Iterator[None]:
        lock = self._turn_queue.lock_for(session_id)
        if not lock.acquire(timeout=-1 if timeout_seconds is None else timeout_seconds):
            raise SessionBusyError(
                f"session {session_id!r}: another turn held its lock past {timeout_seconds}s"
            )
        try:
            yield
        finally:
            lock.release()

    def _manifest_under_the_lock(self, session_id: str) -> SessionManifest:
        manifest = self._catalog.get(session_id)
        if manifest is None:
            raise SessionEndedMidTurnError(
                f"session {session_id!r} vanished before the turn started"
            )
        return manifest

    def _refuse_unless_ending(self, resume_event: TurnEvent | None) -> None:
        if self._refuse_while_stopping is not None and not isinstance(
            resume_event, SessionEndRequested
        ):
            self._refuse_while_stopping()

    def _event_of(
        self,
        manifest: SessionManifest,
        record_root: Path,
        resume_event: TurnEvent | None,
        builder: TurnEventBuilder | None,
    ) -> TurnEvent:
        if builder is None:
            if resume_event is None:
                raise ValueError("turn_sync: pass either resume_event or resume_event_builder")
            return resume_event
        try:
            return builder(manifest, record_root)
        except (RecordGapError, CRCMismatchError) as exc:
            raise refuse_torn_record(self._catalog, manifest.session_id, record_root, exc) from exc

    def _is_fresh(self, session_id: str, record_root: Path) -> bool:
        state, torn_cause = record_state(record_root)
        if state is RecordState.TORN:
            if torn_cause is None:
                raise RuntimeError("record_state reported a torn record without its cause")
            raise refuse_torn_record(self._catalog, session_id, record_root, torn_cause)
        return state is RecordState.EMPTY

    def _run_turn(
        self,
        session_id: str,
        record_root: Path,
        start: Callable[[Runtime], Coroutine[Any, Any, RunResult]],
        verb: str,
        timeout_seconds: float | None,
    ) -> SessionStatus:
        self._catalog.update(session_id, status=SessionStatus.RUNNING)
        handle = TurnHandle()
        handle.record_root_key = record_root_key(record_root)
        self._running_turns.enter(session_id, handle)
        try:
            result: RunResult = threads.run_on_worker(
                start,
                record_root,
                verb=verb,
                timeout_seconds=timeout_seconds,
                handle_out=handle,
                on_pending_interrupt=self._on_pending_interrupt,
            )
        except (RecordGapError, CRCMismatchError) as exc:
            raise refuse_torn_record(self._catalog, session_id, record_root, exc) from exc
        except BaseException:
            self._forget_the_turn(session_id, record_root)
            raise
        finally:
            self._running_turns.leave(session_id)
        return STATUS_AFTER_A_RUN.get(result.status, SessionStatus.PARKED)

    def _forget_the_turn(self, session_id: str, record_root: Path) -> None:
        self._turn_queue.discard_turn_index(session_id)
        try:
            self._catalog.update(session_id, status=scan_record_status(record_root))
        except Exception:  # noqa: BLE001, S110 — the error that broke the turn is the one to raise
            pass

    def _settle(self, session_id: str, event: TurnEvent, status: SessionStatus) -> SessionManifest:
        updated = self._catalog.update(session_id, status=status)
        if isinstance(event, UserMessage) and event.slash_source != CONTINUED_SLASH_SOURCE:
            self._turn_queue.advance_turn_index(session_id)
        if status == SessionStatus.ENDED:
            self._end_callbacks.run(session_id, "its session ended")
        return updated
