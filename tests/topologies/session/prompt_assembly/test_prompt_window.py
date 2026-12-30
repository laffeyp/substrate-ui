# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks the window of a prompt's history: nothing is dropped when it fits, the oldest turns go
first and in one range, and the current turn stays."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from substrate import read_record
from substrate_language_models.token_count import count_tokens
from topologies.session.prompt_assembly.history_window import cut_transcript
from topologies.session.prompt_assembly.history_window import turn_cost
from topologies.session.prompt_assembly.model_prompt import compose_model_prompt
from topologies.session.prompt_assembly.model_prompt import group_by_turn
from topologies.session.prompt_assembly.model_prompt import head_block
from long_session import run_long_session


def _turns(n: int, words: int = 1) -> list[dict[str, Any]]:
    events: list[dict[str, Any]] = []
    seq = 10
    for i in range(n):
        pad = " ".join(["word"] * words)
        events.append(
            {
                "seq": seq,
                "kind": "UserMessage",
                "payload": {"text": f"user {i} {pad}", "turn_index": i},
            }
        )
        events.append(
            {
                "seq": seq + 1,
                "kind": "ModelReply",
                "payload": {"text": f"reply {i} {pad}", "turn_index": i},
            }
        )
        seq += 2
    return events


class _Compaction:
    def __init__(self, dropped: tuple[int, int], kept_from: int, before: int, after: int) -> None:
        self.dropped_seq_range, self.kept_seq_start = dropped, kept_from
        self.tokens_before, self.tokens_after = before, after


def _compose(history: list[dict[str, Any]], ctx: int) -> tuple[str, list[Any]]:
    turns = group_by_turn(history)
    costs = [turn_cost(t) for t in turns]
    _system, head, _reminder, _ = head_block("SEED", [])
    sized: list[tuple[int, int, list[tuple[int, int]]]] = [
        (turn[0]["seq"], cost, []) for turn, cost in zip(turns, costs, strict=True)
    ]
    keep = cut_transcript(sized, count_tokens(head), ctx, ctx // 2, None).keep_from
    kept = [e for t in turns[keep:] for e in t]
    _system, prompt, _seqs = compose_model_prompt(history=kept, seed="SEED", fragments=[])
    compaction: list[Any] = []
    if keep > 0:
        compaction.append(
            _Compaction(
                (turns[0][0]["seq"], turns[keep][0]["seq"] - 1),
                turns[keep][0]["seq"],
                count_tokens(head) + sum(costs),
                count_tokens(prompt),
            )
        )
    return prompt, compaction


def test_nothing_drops_when_the_history_fits() -> None:
    prompt, compaction = _compose(_turns(3), 200_000)
    assert compaction == []
    assert all(f"user {i}" in prompt for i in range(3))


def test_the_oldest_turns_drop_first_and_the_current_turn_stays() -> None:
    history = _turns(20, words=150)
    prompt, compaction = _compose(history, 8_192)
    assert len(compaction) == 1
    comp = compaction[0]
    kept = [i for i in range(20) if f"user {i} " in prompt]
    assert kept and kept == list(range(kept[0], 20)), kept
    assert 19 in kept and 0 not in kept
    assert comp.dropped_seq_range[0] == 10
    assert comp.dropped_seq_range[0] <= comp.dropped_seq_range[1] < comp.kept_seq_start
    assert comp.kept_seq_start == history[2 * kept[0]]["seq"]
    assert comp.tokens_after < comp.tokens_before


def test_the_current_turn_stays_even_when_alone_it_overflows() -> None:
    history = _turns(3, words=6_000)
    prompt, compaction = _compose(history, 8_192)
    assert "user 2 " in prompt
    assert "user 0 " not in prompt and "user 1 " not in prompt
    assert len(compaction) == 1


def test_a_session_that_overflows_records_the_compaction(tmp_path: Path) -> None:
    root = tmp_path / "record"
    run_long_session(root)
    compactions = [e for e in read_record(root) if e["kind"] == "TranscriptCompacted"]
    assert compactions, "twenty 300-word exchanges at an 8,192-token window recorded no compaction"
    for e in compactions:
        lo, hi = e["payload"]["dropped_seq_range"]
        assert lo <= hi < e["payload"]["kept_seq_start"]
