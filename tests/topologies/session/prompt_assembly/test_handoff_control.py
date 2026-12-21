# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks the handoff setting: the text of each position, what is refused, and a change in a
session."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

from topologies.session.prompt_assembly.fragments import control_fragments
from topologies.session.session_vocabulary.controls import HANDOFF_TEXTS
from topologies.session.session_vocabulary.controls import HandoffPosition

from support.session_turns import Capture, record_events, run_turn, whole_prompt
from support.registry_build import make_registry

RARE = HANDOFF_TEXTS[HandoffPosition.RARE]
EAGER = HANDOFF_TEXTS[HandoffPosition.EAGER]


def test_each_position_writes_its_text_and_the_default_writes_none() -> None:
    assert control_fragments("normal", "neutral", "normal") == []
    (rare,) = control_fragments("normal", "neutral", "rare")
    assert rare.text == RARE and rare.provenance == {"control": "handoff", "position": "rare"}
    (eager,) = control_fragments("normal", "neutral", "eager")
    assert eager.text == EAGER
    with pytest.raises(ValueError, match="'sometimes' is not a valid HandoffPosition"):
        control_fragments("normal", "neutral", "sometimes")


def test_the_registry_keeps_and_refuses_positions(tmp_path: Path) -> None:
    reg = make_registry(base=tmp_path / "s", session_topology_factory=lambda *a: None)
    common: dict[str, Any] = dict(
        name=None,
        driver="d",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )
    m = reg.catalog.create(session_id="s_1", handoff="eager", **common)
    assert m.handoff == "eager"
    assert make_registry(base=tmp_path / "s").catalog.get("s_1").handoff == "eager"
    assert (
        reg.manifest_edits.set_controls("s_1", length=None, tone=None, handoff="rare").handoff
        == "rare"
    )
    with pytest.raises(ValueError, match="handoff must be one of"):
        reg.catalog.create(session_id="s_2", handoff="sometimes", **common)


def test_the_session_opens_with_it_and_a_change_reaches_the_next_message(tmp_path: Path) -> None:
    root, driver = tmp_path / "record", Capture()
    run_turn(root, driver, "FIRST", 0, length="normal", tone="neutral", handoff="rare")
    assert RARE in whole_prompt(driver.calls[-1])
    run_turn(root, driver, "SECOND", 1, length="normal", tone="neutral", handoff="eager")
    second = whole_prompt(driver.calls[-1])
    assert EAGER in second and RARE not in second
    assert "Environment update: handoff changed from rare to eager." in second
    events = record_events(root)
    started = next(e["payload"] for e in events if e["kind"] == "SessionStarted")
    assert started["handoff"] == "rare"
    changed = [e["payload"] for e in events if e["kind"] == "SessionChanged"]
    assert {"field": "handoff", "old": "rare", "new": "eager"} in changed
