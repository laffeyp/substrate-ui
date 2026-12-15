# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""TurnQueue alone holds each session's turn lock, the queue depths with their cap and the next turn
indices."""

from __future__ import annotations

from pathlib import Path

import pytest

from topologies.session.turn_execution import queue
from topologies.session.turn_execution.queue import TurnQueue


def never(_session_id: str) -> Path | None:
    return None


def test_a_session_has_one_lock_and_each_session_its_own() -> None:
    turns = TurnQueue(4, never)
    assert turns.lock_for("s_one") is turns.lock_for("s_one")
    assert turns.lock_for("s_one") is not turns.lock_for("s_two")


def test_a_discarded_lock_is_replaced_by_a_new_one() -> None:
    turns = TurnQueue(4, never)
    first = turns.lock_for("s_one")
    turns.discard_lock("s_one")
    assert turns.lock_for("s_one") is not first
    turns.discard_lock("s_missing")


def test_the_cap_refuses_the_turn_past_it_and_a_dequeue_frees_a_slot() -> None:
    turns = TurnQueue(2, never)
    assert turns.turn_queue_cap() == 2
    assert turns.try_enqueue_turn("s_one") == (True, 1)
    assert turns.try_enqueue_turn("s_one") == (True, 2)
    assert turns.try_enqueue_turn("s_one") == (False, 2)
    assert turns.try_enqueue_turn("s_two") == (True, 1)
    turns.dequeue_turn("s_one")
    assert turns.try_enqueue_turn("s_one") == (True, 2)


def test_a_dequeue_below_zero_leaves_no_depth() -> None:
    turns = TurnQueue(2, never)
    turns.dequeue_turn("s_one")
    assert turns.try_enqueue_turn("s_one") == (True, 1)


def test_the_turn_index_is_read_from_the_record_once_then_advanced(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    reads: list[Path] = []
    monkeypatch.setattr(queue, "next_turn_index_from_record", lambda root: reads.append(root) or 3)
    turns = TurnQueue(4, lambda _session_id: tmp_path / "record")
    assert turns.next_turn_index("s_one") == 3
    assert turns.next_turn_index("s_one") == 3
    assert reads == [tmp_path / "record"]
    turns.advance_turn_index("s_one")
    assert turns.next_turn_index("s_one") == 4
    assert len(reads) == 1


def test_a_discarded_turn_index_is_read_again() -> None:
    reads: list[Path] = []

    def record_root_of(session_id: str) -> Path | None:
        reads.append(Path(session_id))
        return None

    turns = TurnQueue(4, record_root_of)
    assert turns.next_turn_index("s_unknown") == 0
    assert turns.next_turn_index("s_unknown") == 0
    assert len(reads) == 1
    turns.discard_turn_index("s_unknown")
    assert turns.next_turn_index("s_unknown") == 0
    assert len(reads) == 2
