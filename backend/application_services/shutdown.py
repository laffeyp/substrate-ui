# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The program's stop: the one claim to begin it, the refusal of a turn once it has begun, and the
sweep that ends every session, language child and background task before the process exits."""

from __future__ import annotations

import threading
import time
import traceback
from typing import Protocol

from topologies.session.session_management.background_work import BackgroundWork
from topologies.session.language_analysis.views_cache import LanguageViews
from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from topologies.session.session_management.ending import SessionEnding
from topologies.session.turn_execution.exceptions import FreshSessionRequiresUserMessageError
from topologies.session.turn_execution.exceptions import SessionBusyError
from topologies.session.exceptions import StoppingError

SHUTDOWN_SWEEP_DEADLINE_S = 30.0
PER_SESSION_TIMEOUT_S = 10.0
RUNS_STOP_WAIT_S = 4.0
END_SOURCE = "daemon_shutdown"


class StopCounts:
    def __init__(self) -> None:
        self.ended = 0
        self.skipped_fresh = 0
        self.skipped_ended = 0
        self.failed = 0
        self.busy = 0
        self.deferred = 0
        self.background_stopped = 0


class RunsToStop(Protocol):
    def in_flight(self) -> bool: ...

    def stop_every_run(self, limit_seconds: float) -> None: ...


class ProgramStop:
    def __init__(
        self,
        language_views: LanguageViews,
        background_work: BackgroundWork,
        one_shot_runs: RunsToStop,
        catalog: SessionCatalog | None = None,
        ending: SessionEnding | None = None,
    ) -> None:
        self._language_views = language_views
        self._background_work = background_work
        self._one_shot_runs = one_shot_runs
        self.catalog = catalog
        self.ending = ending
        self._claim = threading.Lock()
        self._begun = threading.Event()

    def begin_stopping(self) -> bool:
        with self._claim:
            if self._begun.is_set():
                return False
            self._begun.set()
            return True

    def is_stopping(self) -> bool:
        return self._begun.is_set()

    def refuse_while_stopping(self) -> None:
        if self._begun.is_set():
            raise StoppingError

    def end_all_runs(
        self,
        per_session_timeout: float = PER_SESSION_TIMEOUT_S,
        deadline_s: float = SHUTDOWN_SWEEP_DEADLINE_S,
    ) -> StopCounts:
        counts = StopCounts()
        deadline = time.monotonic() + deadline_s
        self._language_views.stop()
        if self._background_work.runs_in_flight() or self._one_shot_runs.in_flight():
            deadline -= 2 * RUNS_STOP_WAIT_S
        if self.catalog is not None and self.ending is not None:
            self._stop_tasks(counts)
            self._end_sessions(self.catalog, self.ending, counts, per_session_timeout, deadline)
        self._stop_runs()
        return counts

    def _stop_tasks(self, counts: StopCounts) -> None:
        try:
            counts.background_stopped = self._background_work.stop_all_tasks("the app quit")
        except Exception as error:  # noqa: BLE001 — the sessions are ended all the same
            traceback.print_exception(error)

    def _stop_runs(self) -> None:
        for stop_every_run in (
            self._background_work.stop_every_run,
            self._one_shot_runs.stop_every_run,
        ):
            try:
                stop_every_run(RUNS_STOP_WAIT_S)
            except Exception as error:  # noqa: BLE001 — the other runs are stopped all the same
                traceback.print_exception(error)

    def _end_sessions(
        self,
        catalog: SessionCatalog,
        ending: SessionEnding,
        counts: StopCounts,
        per_session_timeout: float,
        deadline: float,
    ) -> None:
        for manifest in list(catalog.list_all()):
            if manifest.status in (SessionStatus.ENDED, SessionStatus.INTERRUPTED):
                counts.skipped_ended += 1
                continue
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                counts.deferred += 1
                print(f"[shutdown] deferred {manifest.session_id}: the sweep's deadline passed")
                continue
            wait = min(per_session_timeout, remaining)
            self._end_session(catalog, ending, counts, manifest.session_id, wait)

    def _end_session(
        self,
        catalog: SessionCatalog,
        ending: SessionEnding,
        counts: StopCounts,
        session_id: str,
        wait: float,
    ) -> None:
        try:
            ending.interrupt_then_end(session_id, END_SOURCE, wait, lock_timeout_seconds=wait)
            counts.ended += 1
        except SessionBusyError:
            counts.busy += 1
            print(f"[shutdown] busy {session_id}: a turn held its lock past {wait:.0f}s")
        except FreshSessionRequiresUserMessageError:
            self._mark_ended(catalog, counts, session_id)
        except Exception as error:  # noqa: BLE001 — the sessions after it are ended all the same
            traceback.print_exception(error)
            counts.failed += 1

    def _mark_ended(self, catalog: SessionCatalog, counts: StopCounts, session_id: str) -> None:
        try:
            catalog.update(session_id, status=SessionStatus.ENDED)
            counts.skipped_fresh += 1
        except Exception:  # noqa: BLE001 — the session is counted as failed
            counts.failed += 1
