# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Ending and deleting a session with its descendants, against a real catalog and recording
stand-ins for the dispatcher, the interrupter and the removal."""

from __future__ import annotations

from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.events import SessionEndRequested
from pathlib import Path

import pytest
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from topologies.session.session_management.ending import EndKind
from topologies.session.session_management.ending import SessionEnding
from topologies.session.turn_execution.exceptions import FreshSessionRequiresUserMessageError
from topologies.session.turn_execution.exceptions import SessionEndedMidTurnError
from topologies.session.turn_execution.exceptions import TornRecordOnResumeError
from support.registry_build import make_registry

ROOT, CHILD, GRAND = "s_000000000000e001", "s_000000000000e002", "s_000000000000e003"


class Dispatcher:
    def __init__(
        self, catalog: SessionCatalog, failures: dict[str, BaseException] | None = None
    ) -> None:
        self.catalog = catalog
        self.failures = failures or {}
        self.calls: list[tuple[str, str, float | None, float | None]] = []

    def turn_sync(
        self,
        session_id: str,
        resume_event: SessionEndRequested,
        *,
        timeout_seconds: float | None = None,
        lock_timeout_seconds: float | None = None,
    ) -> tuple[SessionManifest, Path]:
        self.calls.append((session_id, resume_event.source, timeout_seconds, lock_timeout_seconds))
        if session_id in self.failures:
            raise self.failures[session_id]
        manifest = self.catalog.update(session_id, status=SessionStatus.ENDED)
        return manifest, Path(manifest.record_root)


class Interrupter:
    def __init__(self, calls: list[tuple[str, str]]) -> None:
        self.calls = calls

    def interrupt(self, session_id: str, *, tier: str = "hard") -> None:
        self.calls.append((session_id, tier))


class Removal:
    def __init__(self, missing: set[str] | None = None) -> None:
        self.deleted: list[str] = []
        self.missing = missing or set()

    def delete(self, session_id: str) -> None:
        if session_id in self.missing:
            raise KeyError(session_id)
        self.deleted.append(session_id)


def _tree(tmp_path: Path) -> SessionCatalog:
    registry = make_registry(base=tmp_path / "sessions")
    for session_id, parent in ((ROOT, None), (CHILD, ROOT), (GRAND, CHILD)):
        registry.catalog.create(
            session_id=session_id,
            name=None,
            driver="deterministic",
            workspace=str(tmp_path / session_id),
            workspace_shape="flat",
            bundle=None,
            seed="",
            parent=None if parent is None else ParentLink(parent),
            make_repository=False,
        )
    return registry.catalog


def _ending(
    catalog: SessionCatalog,
    failures: dict[str, BaseException] | None = None,
    removal: Removal | None = None,
) -> tuple[SessionEnding, Dispatcher, list[tuple[str, str]], Removal]:
    dispatcher = Dispatcher(catalog, failures)
    interrupts: list[tuple[str, str]] = []
    removal = removal or Removal()
    ending = SessionEnding(catalog, Interrupter(interrupts), dispatcher, removal)  # type: ignore[arg-type]
    return ending, dispatcher, interrupts, removal


def test_descendants_end_deepest_first_and_then_the_session(tmp_path: Path) -> None:
    ending, dispatcher, _, _ = _ending(_tree(tmp_path))
    result = ending.end_with_descendants(ROOT, "user_end")
    assert [(sid, source) for sid, source, *_ in dispatcher.calls] == [
        (GRAND, "composite_parent_end"),
        (CHILD, "composite_parent_end"),
        (ROOT, "user_end"),
    ]
    assert [timeout for _, _, timeout, _ in dispatcher.calls] == [30.0, 30.0, 60.0]
    assert result.kind == EndKind.ENDED and result.status == SessionStatus.ENDED
    assert (result.seq, result.final_seq) == (-1, -1)


def test_a_childs_failure_does_not_stop_its_parents_end(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    ending, dispatcher, _, _ = _ending(_tree(tmp_path), {CHILD: RuntimeError("planted")})
    result = ending.end_with_descendants(ROOT, "user_end")
    assert [sid for sid, *_ in dispatcher.calls] == [GRAND, CHILD, ROOT]
    assert result.kind == EndKind.ENDED
    assert "planted" in capsys.readouterr().err


def test_a_fresh_session_is_marked_ended_and_its_record_is_not_opened(tmp_path: Path) -> None:
    catalog = _tree(tmp_path)
    fresh = FreshSessionRequiresUserMessageError("no record yet")
    ending, _, _, _ = _ending(catalog, {GRAND: fresh, CHILD: fresh, ROOT: fresh})
    result = ending.end_with_descendants(ROOT, "user_end")
    assert result.kind == EndKind.FRESH and result.status == SessionStatus.ENDED
    assert result.record == catalog.get(ROOT).record_root
    for session_id in (ROOT, CHILD, GRAND):
        assert catalog.get(session_id).status == SessionStatus.ENDED
        assert not Path(catalog.get(session_id).record_root).exists()


def test_a_session_that_ended_mid_turn_and_a_torn_record_are_results_not_errors(
    tmp_path: Path,
) -> None:
    catalog = _tree(tmp_path)
    ending, _, _, _ = _ending(catalog, {ROOT: SessionEndedMidTurnError("gone")})
    mid_turn = ending.end_with_descendants(ROOT, "user_end")
    assert mid_turn.kind == EndKind.ENDED_MID_TURN and mid_turn.status == SessionStatus.ENDED
    torn_cause = OSError("bad frame")
    root = Path(catalog.get(ROOT).record_root)
    ending, _, _, _ = _ending(catalog, {ROOT: TornRecordOnResumeError(ROOT, root, torn_cause)})
    torn = ending.end_with_descendants(ROOT, "user_end")
    assert torn.kind == EndKind.TORN and torn.status == SessionStatus.INTERRUPTED
    assert "bad frame" in torn.detail and "Nothing was written" in torn.detail


def test_any_other_failure_of_the_session_itself_is_raised(tmp_path: Path) -> None:
    ending, _, _, _ = _ending(_tree(tmp_path), {ROOT: RuntimeError("planted")})
    with pytest.raises(RuntimeError, match="planted"):
        ending.end_with_descendants(ROOT, "user_end")


def test_a_running_session_is_interrupted_hard_before_its_end_turn(tmp_path: Path) -> None:
    catalog = _tree(tmp_path)
    for session_id in (ROOT, CHILD, GRAND):
        catalog.update(session_id, status=SessionStatus.PARKED)
    catalog.update(CHILD, status=SessionStatus.RUNNING)
    ending, dispatcher, interrupts, _ = _ending(catalog)
    ending.end_with_descendants(ROOT, "user_end")
    assert interrupts == [(CHILD, "hard")]
    assert [sid for sid, *_ in dispatcher.calls] == [GRAND, CHILD, ROOT]


def test_the_sweeps_end_takes_its_own_limits(tmp_path: Path) -> None:
    ending, dispatcher, _, _ = _ending(_tree(tmp_path))
    ending.interrupt_then_end(ROOT, "daemon_shutdown", 7.0, lock_timeout_seconds=7.0)
    assert dispatcher.calls == [(ROOT, "daemon_shutdown", 7.0, 7.0)]


def test_an_unknown_session_is_a_key_error(tmp_path: Path) -> None:
    ending, _, _, _ = _ending(_tree(tmp_path))
    with pytest.raises(KeyError):
        ending.end_with_descendants("s_nope", "user_end")


def test_delete_removes_descendants_deepest_first_and_then_the_session(tmp_path: Path) -> None:
    ending, _, _, removal = _ending(_tree(tmp_path))
    assert ending.delete_with_descendants(ROOT) == (GRAND, CHILD, ROOT)
    assert removal.deleted == [GRAND, CHILD, ROOT]


def test_delete_goes_on_past_a_descendant_that_is_gone_and_raises_for_an_unknown_session(
    tmp_path: Path,
) -> None:
    ending, _, _, removal = _ending(_tree(tmp_path), removal=Removal(missing={CHILD, "s_nope"}))
    assert ending.delete_with_descendants(ROOT) == (GRAND, ROOT)
    assert removal.deleted == [GRAND, ROOT]
    with pytest.raises(KeyError):
        ending.delete_with_descendants("s_nope")
