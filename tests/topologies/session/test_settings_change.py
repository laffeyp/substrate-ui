# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a setting changed between two turns is recorded with its old and new value, against a
committed stream of events, and that the comparison finds a planted change."""

from __future__ import annotations

import asyncio
import copy
import json
from pathlib import Path
from typing import Any

from substrate import Initial, Runtime, all_divergences, read_record
from substrate_language_models.deterministic_responder import DeterministicResponder
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from topologies.session.session_inputs.input_producer import SESSION_INPUT
from substrate_testing.assertions import normalize, pin_frames
from support.session_build import session_config

_FIXTURE_DIR = Path(__file__).resolve().parents[2] / "fixtures" / "characterization"
_FIXTURE = "settings_change.frames.json"


def _one_turn(root: Path, ws: str, text: str, turn_index: int, length: str, tone: str) -> None:
    um = UserMessage(text=text, turn_index=turn_index, assembled_prompt="", slash_source="chat")
    topo = SessionTopology(
        config=session_config(
            driver=DeterministicResponder(seed=0),
            driver_context_tokens=100_000,
            seed="SEED",
            tools={},
            session_id="s_settings_361",
            workspace_path=ws,
            first_turn_user_message=um if turn_index == 0 else None,
            length=length,
            tone=tone,
        )
    )
    rt = Runtime(root, persistent=True)
    if turn_index == 0:
        asyncio.run(rt.run(topo, name="session"))
    else:
        asyncio.run(rt.resume_with(topo, Initial(SESSION_INPUT, um)))


def _run_settings_change(tmp_path: Path) -> tuple[Path, str]:
    ws = str(tmp_path / "ws")
    (tmp_path / "ws").mkdir()
    root = tmp_path / "record"
    _one_turn(root, ws, "hello", 0, length="short", tone="plain")
    _one_turn(root, ws, "again", 1, length="long", tone="warm")
    return root, ws


def test_settings_change_emits_session_changed(tmp_path: Path) -> None:
    root, _ws = _run_settings_change(tmp_path)
    changed = [e["payload"] for e in read_record(root) if e["kind"] == "SessionChanged"]
    by_field = {c["field"]: (c["old"], c["new"]) for c in changed}
    assert by_field["length"] == ("short", "long")
    assert by_field["tone"] == ("plain", "warm")


def test_settings_change_frame_stream_is_pinned(tmp_path: Path) -> None:
    root, ws = _run_settings_change(tmp_path)
    fresh = normalize(list(read_record(root)), workspace_paths=(ws,))
    diffs = pin_frames(fresh, _FIXTURE_DIR / _FIXTURE)
    assert diffs == [], f"settings-change frame stream diverged from the fixture: {diffs[:5]}"


def test_planted_frame_change_is_caught() -> None:
    fixture = _FIXTURE_DIR / _FIXTURE
    assert fixture.exists(), f"settings-change fixture missing at {fixture}"
    committed: list[dict[str, Any]] = json.loads(fixture.read_text(encoding="utf-8"))

    planted = copy.deepcopy(committed)
    target = next(
        i
        for i, e in enumerate(planted)
        if e["kind"] == "SessionChanged" and e["payload"]["field"] == "length"
    )
    planted_seq = int(planted[target]["seq"])
    original = planted[target]["payload"]["new"]
    planted[target]["payload"]["new"] = original + "-planted"

    diffs = all_divergences(committed, planted, {})
    print(
        f"[planted] flipped SessionChanged(length).new at seq {planted_seq} -> "
        f"{[(d.seq, d.field, d.value_a, d.value_b) for d in diffs]}"
    )
    assert len(diffs) == 1
    (d,) = diffs
    assert d.seq == planted_seq
    assert d.field == "new"
    assert d.value_a == original and d.value_b == original + "-planted"
    assert json.loads(fixture.read_text(encoding="utf-8"))[target]["payload"]["new"] == original
