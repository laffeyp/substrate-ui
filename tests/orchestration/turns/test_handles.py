# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""RunningTurns alone holds which turn runs for which session and record root."""

from __future__ import annotations

from pathlib import Path

import pytest

from topologies.session.turn_execution.handles import RunningTurns
from topologies.session.turn_execution.handles import TurnHandle
from topologies.session.turn_execution.handles import record_root_key


def handle_at(root: Path) -> TurnHandle:
    handle = TurnHandle()
    handle.record_root_key = record_root_key(root)
    return handle


def test_a_handle_enters_for_a_session_and_leaves() -> None:
    running = RunningTurns()
    handle = TurnHandle()
    assert running.get("s_one") is None
    running.enter("s_one", handle)
    assert running.get("s_one") is handle
    running.leave("s_one")
    assert running.get("s_one") is None
    running.leave("s_one")


def test_a_handle_is_found_by_its_record_root_in_either_spelling(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = tmp_path / "record"
    root.mkdir()
    running = RunningTurns()
    handle = handle_at(root)
    running.enter("s_one", handle)
    running.enter("s_two", handle_at(tmp_path / "other"))
    monkeypatch.chdir(tmp_path)
    assert running.running_handle_at(root) is handle
    assert running.running_handle_at("record") is handle
    assert running.running_handle_at(tmp_path / "never") is None


def test_a_handle_with_no_record_root_is_never_found_by_one() -> None:
    running = RunningTurns()
    running.enter("s_one", TurnHandle())
    assert running.running_handle_at("anywhere") is None


def test_a_new_handle_holds_nothing_yet() -> None:
    handle = TurnHandle()
    assert (handle.loop, handle.task, handle.runtime, handle.pending) == (None, None, None, None)
