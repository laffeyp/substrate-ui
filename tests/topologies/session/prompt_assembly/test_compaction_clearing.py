# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that compaction clears old tool output before it drops a turn, so that requests and
replies outlast a turn of heavy reading."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path

from substrate import Initial, read_record
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from topologies.session.prompt_assembly.history_window import cut_transcript
from topologies.session.prompt_assembly.model_prompt import TURN_EVENT_KINDS
from topologies.session.prompt_assembly.model_prompt import compose_model_prompt
from topologies.session.session_inputs.input_producer import SESSION_INPUT
from substrate_tools.tool import Tool, ToolContext

from support.text import varied_text
from substrate_testing.responders import plain_respond_to
from support.session_build import session_config


def _turn(seq: int, base: int, outputs: int, each: int) -> tuple[int, int, list[tuple[int, int]]]:
    savings = [(seq + 2 * (i + 1), each) for i in range(outputs)]
    return (seq, base + outputs * each, savings)


def test_a_transcript_within_the_window_less_the_reply_is_sent_whole() -> None:
    turns = [_turn(10, 425_000, 0, 0), _turn(20, 425_000, 0, 0)]
    plan = cut_transcript(turns, 1_000, 1_000_000, 128_000, None)
    assert (plan.keep_from, plan.cleared_through) == (0, None)
    assert plan.tokens_after == 851_000


def test_a_longer_transcript_is_cut_to_the_window_less_the_reply() -> None:
    turns = [_turn(10 + 10 * i, 90_000, 0, 0) for i in range(10)]
    plan = cut_transcript(turns, 1_000, 1_000_000, 128_000, None)
    assert plan.keep_from == 1
    assert plan.tokens_after <= 1_000_000 - 128_000


def test_the_current_turn_stays_though_it_alone_passes_the_limit() -> None:
    turns = [_turn(10, 1_000, 0, 0), _turn(20, 900_000, 0, 0)]
    plan = cut_transcript(turns, 1_000, 1_000_000, 128_000, None)
    assert plan.keep_from == 1


def test_old_outputs_are_cleared_before_any_turn_is_dropped() -> None:
    turns = [_turn(10, 400_000, 10, 50_000), _turn(600, 1_000, 0, 0)]
    plan = cut_transcript(turns, 1_000, 1_000_000, 128_000, None)
    assert plan.keep_from == 0 and plan.cleared_through is not None
    assert plan.tokens_after <= 1_000_000 - 128_000


def test_a_transcript_that_fits_is_left_alone() -> None:
    plan = cut_transcript([_turn(10, 100, 2, 50)], 0, 10_000, 4_000, None)
    assert plan.keep_from == 0 and plan.cleared_through is None


def test_old_outputs_clear_only_until_the_transcript_fits() -> None:
    turns = [_turn(10, 100, 10, 500), _turn(40, 100, 1, 50)]
    plan = cut_transcript(turns, 0, 10_000, 4_000, None)
    assert plan.keep_from == 0 and plan.cleared_through is None
    turns = [_turn(10, 100, 20, 500), _turn(60, 100, 1, 50)]
    plan = cut_transcript(turns, 0, 10_000, 4_000, None)
    assert plan.keep_from == 0
    assert plan.cleared_through is not None and 5_500 < plan.tokens_after <= 6_000
    assert all(s > plan.cleared_through for s, _t in turns[-1][2])


def test_the_current_turns_newest_three_stay_whole() -> None:
    turns = [_turn(10, 100, 2, 50), _turn(20, 100, 20, 500)]
    plan = cut_transcript(turns, 0, 10_000, 4_000, None)
    newest = sorted(s for s, _t in turns[-1][2])[-3:]
    assert plan.cleared_through is not None and all(s > plan.cleared_through for s in newest)


def test_a_finished_turns_outputs_clear_oldest_first() -> None:
    turns = [_turn(10, 500, 0, 0), _turn(20, 500, 3, 19_000), _turn(40, 300, 0, 0)]
    plan = cut_transcript(turns, 3_000, 100_000, 40_000, None)
    oldest = turns[1][2][0][0]
    assert plan.keep_from == 0 and plan.cleared_through == oldest
    assert plan.tokens_after <= 100_000 - 40_000


def test_the_cut_holds_still_while_the_transcript_fits() -> None:
    turns = [_turn(10, 100, 20, 500), _turn(60, 100, 1, 50)]
    first = cut_transcript(turns, 0, 10_000, 4_000, None)
    grown = [*turns, _turn(70, 200, 0, 0)]
    again = cut_transcript(grown, 0, 10_000, 4_000, first.cleared_through)
    assert again.cleared_through == first.cleared_through and again.keep_from == 0


def test_whole_turns_drop_only_after_every_clearable_output_is_cleared() -> None:
    turns = [_turn(10 + 100 * i, 2_000, 3, 100) for i in range(6)]
    plan = cut_transcript(turns, 0, 10_000, 4_000, None)
    outputs = sorted(s for _a, _c, sav in turns for s, _t in sav)
    assert plan.keep_from > 0
    assert plan.cleared_through == outputs[-2]


def test_the_codex_case_keeps_every_turn() -> None:
    turns = [
        _turn(17, 2_000, 30, 300),
        _turn(90, 4_000, 60, 2_350),
        _turn(147, 600, 0, 0),
    ]
    plan = cut_transcript(turns, 3_000, 100_000, 40_000, None)
    assert plan.keep_from == 0
    assert plan.tokens_after <= 60_000


_BIG = varied_text(3_000)


def _read(args: list[object], ctx: ToolContext | None = None) -> str:
    return f"OUT-{args[0] if args else 0} {_BIG}"


_TOOLS = {
    "read": Tool(
        "read",
        "read(i) -> a long text",
        True,
        _read,
        schema={"type": "object", "properties": {"i": {"type": "integer"}}, "required": ["i"]},
    )
}


class _ReadsOnce:
    name = "reads-once"
    respond = plain_respond_to

    def _reply(self, prompt: str) -> str:
        last_user = prompt.rfind("USER:")
        if "RESULT" in prompt[last_user:]:
            return "answered " + prompt[last_user + 6 : last_user + 12]
        n = prompt.count("USER:")
        return json.dumps({"name": "read", "arguments": {"i": n}})


def _session(root: Path, turns: int) -> None:
    for i in range(turns):
        um = UserMessage(
            text=f"request-{i}", turn_index=i, assembled_prompt="", slash_source="chat"
        )
        topo = SessionTopology(
            config=session_config(
                driver=_ReadsOnce(),
                driver_name="reads-once",
                context_window=8_192,
                max_output_tokens=3_277,
                seed="SEED",
                tools=dict(_TOOLS),
                session_id="s292",
                workspace_path=str(root.parent),
                first_turn_user_message=um if i == 0 else None,
            )
        )
        asyncio.run(
            topo.run(root, name="session", persistent=True)
            if i == 0
            else topo.resume(root, Initial(SESSION_INPUT, um))
        )


def test_a_session_clears_tool_output_and_keeps_every_request(tmp_path: Path) -> None:
    root = tmp_path / "record"
    _session(root, 8)
    envs = list(read_record(root, resolve_blobs=True))
    prompts = [e for e in envs if e["kind"] == "PromptComposed"]
    last = prompts[-1]["payload"]["text"]
    assert all(f"USER: request-{i}" in last for i in range(8))
    assert "[cleared: read, seq" in last

    cuts = [e["payload"] for e in envs if e["kind"] == "TranscriptCompacted"]
    assert cuts and all(c["strategy"] == "tool_output_cleared" for c in cuts)
    keys = [(c["cleared_through_seq"], c.get("dropped_seq_range")) for c in cuts]
    assert all(a != b for a, b in zip(keys, keys[1:], strict=False))
    bounds = [c["cleared_through_seq"] for c in cuts]
    assert bounds == sorted(bounds)
    assert len(cuts) < len(prompts)

    fires = [
        e
        for e in envs
        if e["kind"] == "substrate.TriggerFired" and e["payload"].get("factory") == "model"
    ]
    for fire, pc in zip(fires, prompts, strict=True):
        ticket = fire["payload"]["resolved_input"]["history_ref"]
        kept = [
            e
            for e in envs
            if ticket["from_seq"] <= e["seq"] <= ticket["to_seq"] and e["kind"] in TURN_EVENT_KINDS
        ]
        _system, expected, _ = compose_model_prompt(
            history=kept,
            seed="SEED",
            fragments=[],
            cleared_through=ticket.get("cleared_through"),
        )
        history_block = expected[expected.index("[transcript:") :]
        assert history_block in pc["payload"]["text"]


def test_under_pressure_the_current_turn_keeps_only_its_latest_result() -> None:
    turns = [_turn(10, 300, 0, 0), _turn(20, 100, 3, 1_500)]
    plan = cut_transcript(turns, 440, 5_000, 2_000, None)
    latest = max(s for s, _t in turns[-1][2])
    assert plan.keep_from == 0
    assert plan.cleared_through is not None and plan.cleared_through < latest
