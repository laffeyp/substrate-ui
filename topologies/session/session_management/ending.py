# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Ending a session with everything under it, and deleting it: descendants first, deepest first,
each a hard interrupt and then `SessionEndRequested` as a turn. A fresh session is marked ended and
its record is not opened. A child's failure does not stop its parent's end."""

from __future__ import annotations

import traceback
from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path

from topologies.session.session_inputs.interrupt import Interrupter
from topologies.session.session_records.record_tail import tail_seq
from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from topologies.session.session_records.run_lineage import parent_links
from topologies.session.session_management.removal import SessionRemoval
from topologies.session.turn_execution.exceptions import FreshSessionRequiresUserMessageError
from topologies.session.turn_execution.exceptions import SessionEndedMidTurnError
from topologies.session.turn_execution.exceptions import TornRecordOnResumeError
from topologies.session.turn_execution.dispatcher import TurnDispatcher
from topologies.session.events import SessionEndRequested

DESCENDANT_END_SECONDS = 30.0
SESSION_END_SECONDS = 60.0
DESCENDANT_END_SOURCE = "composite_parent_end"


class EndKind(StrEnum):
    ENDED = "ended"
    ENDED_MID_TURN = "ended_mid_turn"
    FRESH = "fresh"
    TORN = "torn"


@dataclass(frozen=True)
class EndResult:
    kind: EndKind
    status: SessionStatus
    seq: int
    final_seq: int
    record: str
    detail: str = ""


class SessionEnding:
    def __init__(
        self,
        catalog: SessionCatalog,
        interrupter: Interrupter,
        dispatcher: TurnDispatcher,
        removal: SessionRemoval,
    ) -> None:
        self._catalog = catalog
        self._interrupter = interrupter
        self._dispatcher = dispatcher
        self._removal = removal

    def interrupt_then_end(
        self,
        session_id: str,
        source: str,
        timeout_seconds: float,
        lock_timeout_seconds: float | None = None,
    ) -> tuple[SessionManifest, Path]:
        manifest = self._catalog.get(session_id)
        if manifest is not None and manifest.status == SessionStatus.RUNNING:
            try:
                self._interrupter.interrupt(session_id, tier="hard")
            except Exception as exc:  # noqa: BLE001
                traceback.print_exception(exc)
        return self._dispatcher.turn_sync(
            session_id,
            resume_event=SessionEndRequested(session_id=session_id, source=source),
            timeout_seconds=timeout_seconds,
            lock_timeout_seconds=lock_timeout_seconds,
        )

    def end_with_descendants(self, session_id: str, source: str) -> EndResult:
        manifest = self._catalog.get(session_id)
        if manifest is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        for descendant in parent_links.descendants(self._catalog.list_all(), session_id):
            self._end_descendant(descendant.session_id)
        seq_at_start = tail_seq(Path(manifest.record_root))
        try:
            updated, root_after = self.interrupt_then_end(session_id, source, SESSION_END_SECONDS)
        except SessionEndedMidTurnError:
            return EndResult(
                EndKind.ENDED_MID_TURN,
                SessionStatus.ENDED,
                seq_at_start,
                seq_at_start,
                manifest.record_root,
            )
        except FreshSessionRequiresUserMessageError:
            self._catalog.update(session_id, status=SessionStatus.ENDED)
            return EndResult(
                EndKind.FRESH,
                SessionStatus.ENDED,
                seq_at_start,
                seq_at_start,
                manifest.record_root,
            )
        except TornRecordOnResumeError as exc:
            return EndResult(
                EndKind.TORN,
                SessionStatus.INTERRUPTED,
                seq_at_start,
                seq_at_start,
                manifest.record_root,
                str(exc),
            )
        return EndResult(
            EndKind.ENDED, updated.status, seq_at_start, tail_seq(root_after), str(root_after)
        )

    def delete_with_descendants(self, session_id: str) -> tuple[str, ...]:
        removed: list[str] = []
        for descendant in parent_links.descendants(self._catalog.list_all(), session_id):
            try:
                self._removal.delete(descendant.session_id)
            except KeyError:
                continue
            removed.append(descendant.session_id)
        self._removal.delete(session_id)
        return (*removed, session_id)

    def _end_descendant(self, session_id: str) -> None:
        try:
            self.interrupt_then_end(session_id, DESCENDANT_END_SOURCE, DESCENDANT_END_SECONDS)
        except FreshSessionRequiresUserMessageError:
            self._catalog.update(session_id, status=SessionStatus.ENDED)
        except Exception:  # noqa: BLE001
            traceback.print_exc()
