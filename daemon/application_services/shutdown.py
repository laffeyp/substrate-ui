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
    ) -> dict[str, int]:
        result = {
            "ended": 0,
            "skipped_fresh": 0,
            "skipped_ended": 0,
            "failed": 0,
            "busy": 0,
            "deferred": 0,
            "background_stopped": 0,
        }
        started = time.monotonic()
        self._language_views.stop()
        runs_in_flight = self._background_work.runs_in_flight() or self._one_shot_runs.in_flight()
        sessions_deadline_s = deadline_s - (2 * RUNS_STOP_WAIT_S if runs_in_flight else 0.0)
        if self.catalog is not None and self.ending is not None:
            self._end_sessions(
                self.catalog, self.ending, result, started, per_session_timeout, sessions_deadline_s
            )
        self._stop_runs()
        return result

    def _stop_runs(self) -> None:
        for stop_every_run in (
            self._background_work.stop_every_run,
            self._one_shot_runs.stop_every_run,
        ):
            try:
                stop_every_run(RUNS_STOP_WAIT_S)
            except Exception as exc:  # noqa: BLE001
                traceback.print_exception(exc)

    def _end_sessions(
        self,
        catalog: SessionCatalog,
        ending: SessionEnding,
        result: dict[str, int],
        started: float,
        per_session_timeout: float,
        deadline_s: float,
    ) -> None:
        try:
            result["background_stopped"] = self._background_work.stop_all_tasks("the app quit")
        except Exception as exc:  # noqa: BLE001
            traceback.print_exception(exc)
        for manifest in list(catalog.list_all()):
            if manifest.status in (SessionStatus.ENDED, SessionStatus.INTERRUPTED):
                result["skipped_ended"] += 1
                continue
            remaining = deadline_s - (time.monotonic() - started)
            if remaining <= 0:
                result["deferred"] += 1
                print(f"[shutdown] deferred {manifest.session_id}: the sweep's deadline passed")
                continue
            wait = min(per_session_timeout, remaining)
            try:
                ending.interrupt_then_end(
                    manifest.session_id, END_SOURCE, wait, lock_timeout_seconds=wait
                )
                result["ended"] += 1
            except SessionBusyError:
                result["busy"] += 1
                print(
                    f"[shutdown] busy {manifest.session_id}: a turn held its lock past {wait:.0f}s"
                )
            except Exception as exc:  # noqa: BLE001
                if isinstance(exc, FreshSessionRequiresUserMessageError):
                    try:
                        catalog.update(manifest.session_id, status=SessionStatus.ENDED)
                        result["skipped_fresh"] += 1
                    except Exception:  # noqa: BLE001
                        result["failed"] += 1
                    continue
                traceback.print_exception(exc)
                result["failed"] += 1
