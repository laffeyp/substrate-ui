# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The program's stop: one claim that only the first caller wins, the refusal of a turn once it has
begun, and the sweep's seven counts with nothing but the owners it is given."""

from __future__ import annotations

import threading
from pathlib import Path

import pytest
from topologies.session.session_management.background_work import BackgroundWork
from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from backend.application_services.shutdown import RUNS_STOP_WAIT_S
from backend.application_services.shutdown import ProgramStop
from topologies.session.turn_execution.exceptions import FreshSessionRequiresUserMessageError
from topologies.session.turn_execution.exceptions import SessionBusyError
from topologies.session.exceptions import StoppingError
from support.registry_build import make_registry

pytestmark = pytest.mark.timeout(30)


class Language:
    def __init__(self) -> None:
        self.stopped = 0

    def stop(self) -> int:
        self.stopped += 1
        return 0


class NoRuns:
    def __init__(self, *, flying: bool = False, ending: Ending | None = None) -> None:
        self.flying = flying
        self.ending = ending
        self.limits: list[float] = []
        self.sessions_ended_before: list[int] = []

    def in_flight(self) -> bool:
        return self.flying

    def stop_every_run(self, limit_seconds: float) -> None:
        self.limits.append(limit_seconds)
        if self.ending is not None:
            self.sessions_ended_before.append(len(self.ending.calls))


class Ending:
    def __init__(self, outcomes: dict[str, BaseException | None]) -> None:
        self.outcomes = outcomes
        self.calls: list[tuple[str, str, float, float | None]] = []

    def interrupt_then_end(
        self,
        session_id: str,
        source: str,
        timeout_seconds: float,
        lock_timeout_seconds: float | None = None,
    ) -> None:
        self.calls.append((session_id, source, timeout_seconds, lock_timeout_seconds))
        failure = self.outcomes.get(session_id)
        if failure is not None:
            raise failure


def _catalog(tmp_path: Path, statuses: dict[str, SessionStatus]) -> SessionCatalog:
    catalog = make_registry(base=tmp_path / "sessions").catalog
    for session_id, status in statuses.items():
        catalog.create(
            session_id=session_id,
            name=None,
            driver="deterministic",
            workspace=str(tmp_path / session_id),
            workspace_shape="flat",
            bundle=None,
            seed="",
            make_repository=False,
        )
        catalog.update(session_id, status=status)
    return catalog


def _stop(
    tmp_path: Path,
    outcomes: dict[str, BaseException | None],
    statuses: dict[str, SessionStatus],
    *,
    flying: bool = False,
) -> tuple[ProgramStop, Ending, Language, SessionCatalog]:
    catalog = _catalog(tmp_path, statuses)
    ending, language = Ending(outcomes), Language()
    runs = NoRuns(flying=flying, ending=ending)
    stop = ProgramStop(language, BackgroundWork(), runs, catalog, ending)  # type: ignore[arg-type]
    return stop, ending, language, catalog


def test_only_the_first_caller_begins_the_stop(tmp_path: Path) -> None:
    stop, _, _, _ = _stop(tmp_path, {}, {})
    assert not stop.is_stopping()
    results: list[bool] = []
    callers = [
        threading.Thread(target=lambda: results.append(stop.begin_stopping())) for _ in range(16)
    ]
    for caller in callers:
        caller.start()
    for caller in callers:
        caller.join()
    assert results.count(True) == 1 and results.count(False) == 15
    assert stop.is_stopping()
    assert not stop.begin_stopping()


def test_a_turn_is_refused_only_once_the_stop_has_begun(tmp_path: Path) -> None:
    stop, _, _, _ = _stop(tmp_path, {}, {})
    stop.refuse_while_stopping()
    stop.begin_stopping()
    with pytest.raises(StoppingError, match="the daemon is shutting down"):
        stop.refuse_while_stopping()


def test_two_stops_do_not_share_a_claim(tmp_path: Path) -> None:
    first, _, _, _ = _stop(tmp_path / "first", {}, {})
    second, _, _, _ = _stop(tmp_path / "second", {}, {})
    assert first.begin_stopping() and second.begin_stopping()


def test_the_sweep_with_no_sessions_stops_the_language_children_and_counts_nothing(
    tmp_path: Path,
) -> None:
    stop, _, language, _ = _stop(tmp_path, {}, {})
    assert vars(stop.end_all_runs()) == dict.fromkeys(
        [
            "ended",
            "skipped_fresh",
            "skipped_ended",
            "failed",
            "busy",
            "deferred",
            "background_stopped",
        ],
        0,
    )
    assert language.stopped == 1


def test_the_sweep_sorts_each_session_into_one_count(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    ids = [f"s_00000000000f{n:03d}" for n in range(1, 8)]
    parked, fresh, ended, interrupted, busy, failing, late = ids
    stop, ending, language, catalog = _stop(
        tmp_path,
        {
            fresh: FreshSessionRequiresUserMessageError("no record"),
            busy: SessionBusyError("held"),
            failing: RuntimeError("planted"),
        },
        {
            parked: SessionStatus.PARKED,
            fresh: SessionStatus.PARKED,
            ended: SessionStatus.ENDED,
            interrupted: SessionStatus.INTERRUPTED,
            busy: SessionStatus.PARKED,
            failing: SessionStatus.PARKED,
            late: SessionStatus.PARKED,
        },
    )
    result = stop.end_all_runs(per_session_timeout=2.0, deadline_s=100.0)
    assert vars(result) == {
        "ended": 2,
        "skipped_fresh": 1,
        "skipped_ended": 2,
        "failed": 1,
        "busy": 1,
        "deferred": 0,
        "background_stopped": 0,
    }
    assert catalog.get(fresh).status == SessionStatus.ENDED
    assert {(sid, source) for sid, source, *_ in ending.calls} == {
        (sid, "daemon_shutdown") for sid in (parked, fresh, busy, failing, late)
    }
    assert all(wait <= 2.0 and lock == wait for _, _, wait, lock in ending.calls)
    assert language.stopped == 1
    out = capsys.readouterr()
    assert f"[shutdown] busy {busy}: a turn held its lock past 2s" in out.out
    assert "planted" in out.err


def test_a_session_past_the_deadline_is_deferred_and_never_ended(tmp_path: Path) -> None:
    stop, ending, _, _ = _stop(
        tmp_path,
        {},
        {"s_00000000000fa01": SessionStatus.PARKED, "s_00000000000fa02": SessionStatus.PARKED},
    )
    result = stop.end_all_runs(per_session_timeout=1.0, deadline_s=0.0)
    assert result.deferred == 2 and result.ended == 0
    assert ending.calls == []


def test_the_runs_share_comes_off_the_sessions_deadline_when_a_run_is_in_flight(
    tmp_path: Path,
) -> None:
    stop, ending, _, _ = _stop(
        tmp_path, {}, {"s_00000000000fb01": SessionStatus.PARKED}, flying=True
    )
    result = stop.end_all_runs(per_session_timeout=1.0, deadline_s=2 * RUNS_STOP_WAIT_S)
    assert result.deferred == 1 and result.ended == 0
    assert ending.calls == []


def test_the_sessions_keep_the_whole_deadline_when_no_run_is_in_flight(tmp_path: Path) -> None:
    stop, ending, _, _ = _stop(tmp_path, {}, {"s_00000000000fb02": SessionStatus.PARKED})
    result = stop.end_all_runs(per_session_timeout=1.0, deadline_s=2 * RUNS_STOP_WAIT_S)
    assert result.deferred == 0 and result.ended == 1
    assert len(ending.calls) == 1


def test_the_runs_are_stopped_after_every_session_has_been_asked_to_end(tmp_path: Path) -> None:
    parked = ("s_00000000000fb03", "s_00000000000fb04")
    catalog = _catalog(tmp_path, dict.fromkeys(parked, SessionStatus.PARKED))
    ending = Ending({})
    runs = NoRuns(flying=True, ending=ending)
    stop = ProgramStop(Language(), BackgroundWork(), runs, catalog, ending)  # type: ignore[arg-type]

    stop.end_all_runs(per_session_timeout=1.0, deadline_s=100.0)

    assert runs.limits == [RUNS_STOP_WAIT_S]
    assert runs.sessions_ended_before == [2]
