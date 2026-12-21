# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a model step records the range of its history and not a copy of it, and that the
prompt built from the range is the one built from the whole record."""

from __future__ import annotations

import json
from pathlib import Path

from substrate import read_record
from topologies.session.prompt_assembly.model_prompt import TURN_EVENT_KINDS
from topologies.session.prompt_assembly.model_prompt import compose_model_prompt
from long_session import run_long_session


def test_the_recorded_input_is_a_small_ticket_and_the_prompt_matches_the_record(
    tmp_path: Path,
) -> None:
    root = tmp_path / "record"
    run_long_session(root)
    envs = list(read_record(root, resolve_blobs=True))
    model_fires = [
        e
        for e in envs
        if e["kind"] == "substrate.TriggerFired" and e["payload"].get("factory") == "model"
    ]
    prompts = [e["payload"]["text"] for e in envs if e["kind"] == "PromptComposed"]
    assert len(model_fires) == len(prompts) == 20

    sizes = [len(json.dumps(e["payload"].get("resolved_input"))) for e in model_fires]
    assert max(sizes) < 400, sizes
    assert not any("input_blob" in e["payload"] for e in model_fires)

    for fire, prompt in zip(model_fires, prompts, strict=True):
        ticket = fire["payload"]["resolved_input"]["history_ref"]
        kept = [
            e
            for e in envs
            if ticket["from_seq"] <= e["seq"] <= ticket["to_seq"] and e["kind"] in TURN_EVENT_KINDS
        ]
        _system, expected, _ = compose_model_prompt(history=kept, seed="SEED", fragments=[])
        assert prompt == expected

    compactions = [e for e in envs if e["kind"] == "TranscriptCompacted"]
    assert compactions, "twenty 300-word exchanges at 8,192 tokens recorded no compaction"
