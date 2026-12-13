# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A turn on a session: first turn or later, the torn-record refusal, the status flips and the
topology factory, with the four exceptions a turn raises."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from pathlib import Path
from typing import TYPE_CHECKING, Any

from substrate import CRCMismatchError, RecordGapError, RunStatus, Runtime, SegmentDamagedError
from orchestration.registry.catalog import SessionCatalog
from orchestration.registry.end_callbacks import EndCallbacks
from orchestration.registry.manifest import SessionManifest, SessionStatus
from orchestration.registry.record_status import record_state, scan_record_status
from orchestration.turns import threads
from orchestration.turns.handles import RunningTurns, TurnHandle, record_root_key
from orchestration.turns.queue import TurnQueue
from orchestration.vocabulary.events import SessionEndRequested, UserMessage
from orchestration.vocabulary.kinds import CONTINUED_SLASH_SOURCE

if TYPE_CHECKING:
    from substrate import Topology


class SessionEndedMidTurn(Exception):
    pass


class SessionBusy(TimeoutError):
    pass


class FreshSessionRequiresUserMessage(Exception):
    pass


class TornRecordOnResume(Exception):
    def __init__(self, session_id: str, record_root: Path, cause: BaseException) -> None:
        super().__init__(
            f"{_what_is_wrong(cause)} Nothing was written to it. "
            f"A new session can be opened; this one can be deleted."
        )
        self.session_id = session_id
        self.record_root = record_root
        self.cause = cause


def _what_is_wrong(cause: BaseException) -> str:
    if isinstance(cause, SegmentDamagedError) and cause.line is not None:
        expected = (
            f", where seq {cause.expected_seq} was expected"
            if cause.expected_seq is not None
            else ""
        )
        return (
            f"This session's record is damaged at line {cause.line}{expected}. "
            f"The turns before the damage still read."
        )
    return f"This session's record cannot be read to its end ({type(cause).__name__}: {cause})."


def refuse_torn_record(
    catalog: SessionCatalog, session_id: str, record_root: Path, cause: BaseException
) -> TornRecordOnResume:
    catalog.update(session_id, status=SessionStatus.INTERRUPTED)
    return TornRecordOnResume(session_id, record_root, cause)


SessionTopologyFactory = Callable[
    ["SessionManifest", Any],
    "Topology",
]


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

    def _refuse_unless_ending(self, resume_event: Any) -> None:
        if self._refuse_while_stopping is not None and not isinstance(
            resume_event, SessionEndRequested
        ):
            self._refuse_while_stopping()

    def _update_status(self, session_id: str, status: SessionStatus) -> SessionManifest:
        return self._catalog.update(session_id, status=status)

    def turn_sync(
        self,
        session_id: str,
        resume_event: Any = None,
        *,
        timeout_seconds: float | None = None,
        resume_event_builder: Callable[[SessionManifest, Path], Any] | None = None,
        lock_timeout_seconds: float | None = None,
    ) -> tuple[SessionManifest, Path]:
        if self._session_topology_factory is None:
            raise RuntimeError(
                "TurnDispatcher.turn_sync: no session_topology_factory was injected at "
                "construction. Daemon (substrate-ui/server.py) supplies one at boot; "
                "tests must pass one to Sessions(...) explicitly."
            )
        manifest = self._catalog.get(session_id)
        if manifest is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        threading_lock = self._turn_queue.lock_for(session_id)
        if not threading_lock.acquire(
            timeout=-1 if lock_timeout_seconds is None else lock_timeout_seconds
        ):
            raise SessionBusy(
                f"session {session_id!r}: another turn held its lock past {lock_timeout_seconds}s"
            )
        try:
            live_manifest = self._catalog.get(session_id)
            if live_manifest is None:
                raise SessionEndedMidTurn(
                    f"session {session_id!r} vanished before the turn started"
                )
            self._refuse_unless_ending(resume_event)
            record_root = Path(live_manifest.record_root)
            if resume_event_builder is not None:
                effective_resume_event = resume_event_builder(live_manifest, record_root)
            else:
                if resume_event is None:
                    raise ValueError("turn_sync: pass either resume_event or resume_event_builder")
                effective_resume_event = resume_event

            status_of_record, torn_cause = record_state(record_root)
            if status_of_record == "torn":
                if torn_cause is None:
                    raise RuntimeError("record_state reported a torn record without its cause")
                raise refuse_torn_record(self._catalog, session_id, record_root, torn_cause)
            is_fresh_record = status_of_record == "empty"
            if is_fresh_record:
                if not isinstance(effective_resume_event, UserMessage):
                    raise FreshSessionRequiresUserMessage(
                        f"session {session_id!r} has no record yet; the first-turn "
                        f"resume event must be a UserMessage (got "
                        f"{type(effective_resume_event).__name__!r})"
                    )
                factory = self._session_topology_factory(live_manifest, effective_resume_event)
            else:
                factory = self._session_topology_factory(live_manifest, None)
            self._update_status(session_id, SessionStatus.RUNNING)
            turn_handle = TurnHandle()
            turn_handle.record_root_key = record_root_key(record_root)
            self._running_turns.enter(session_id, turn_handle)
            try:
                if is_fresh_record:
                    result = threads.run_on_worker(
                        lambda runtime: runtime.run(factory, name="session"),
                        record_root,
                        verb="run",
                        timeout_seconds=timeout_seconds,
                        handle_out=turn_handle,
                        on_pending_interrupt=self._on_pending_interrupt,
                    )
                else:
                    result = threads.run_on_worker(
                        lambda runtime: runtime.resume(
                            factory, resume_event=effective_resume_event
                        ),
                        record_root,
                        verb="resume",
                        timeout_seconds=timeout_seconds,
                        handle_out=turn_handle,
                        on_pending_interrupt=self._on_pending_interrupt,
                    )
            except (RecordGapError, CRCMismatchError) as exc:
                raise refuse_torn_record(self._catalog, session_id, record_root, exc) from exc
            except BaseException:
                self._turn_queue.discard_turn_index(session_id)
                try:
                    self._update_status(session_id, scan_record_status(record_root))
                except Exception:  # noqa: BLE001, S110
                    pass
                raise
            finally:
                self._running_turns.leave(session_id)
            result_status = getattr(result, "status", "paused")
            if result_status == RunStatus.FINALISED:
                new_status: SessionStatus = SessionStatus.ENDED
            elif result_status == RunStatus.FAILED:
                new_status = SessionStatus.INTERRUPTED
            else:
                new_status = SessionStatus.PARKED
            updated = self._update_status(session_id, new_status)
            if isinstance(effective_resume_event, UserMessage) and (
                effective_resume_event.slash_source != CONTINUED_SLASH_SOURCE
            ):
                self._turn_queue.advance_turn_index(session_id)
            if new_status == SessionStatus.ENDED:
                self._end_callbacks.run(session_id, "its session ended")
            return updated, record_root
        finally:
            threading_lock.release()
