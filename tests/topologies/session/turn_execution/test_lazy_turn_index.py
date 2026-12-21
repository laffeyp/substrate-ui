# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the scan of the store reads no record for its turns, and that a session's index is
worked out once, when it is first asked for."""

from __future__ import annotations

from pathlib import Path

from topologies.session.turn_execution import queue
from support.registry_build import make_registry


def test_turn_index_is_derived_lazily_once(tmp_path: Path, monkeypatch) -> None:
    first = make_registry(base=tmp_path)
    first.catalog.create(
        session_id="s_0123456789abcdef",
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed="0",
    )

    calls: list[Path] = []
    monkeypatch.setattr(queue, "next_turn_index_from_record", lambda root: calls.append(root) or 3)

    reborn = make_registry(base=tmp_path)
    reborn.catalog.boot_scan()
    assert calls == [], "boot_scan must not read records for turn indexes"

    assert reborn.turn_queue.next_turn_index("s_0123456789abcdef") == 3
    assert reborn.turn_queue.next_turn_index("s_0123456789abcdef") == 3
    assert len(calls) == 1, "the record is read once, on first use"

    reborn.turn_queue.advance_turn_index("s_0123456789abcdef")
    assert reborn.turn_queue.next_turn_index("s_0123456789abcdef") == 4
    assert len(calls) == 1

    assert reborn.turn_queue.next_turn_index("s_unknown") == 0
