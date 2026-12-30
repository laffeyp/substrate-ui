# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session records a `TranscriptCompacted` only when its transcript passes the context window less
the maximum output tokens."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

from substrate import Initial, read_record
from substrate_testing.responders import plain_respond_to
from topologies.session.topology import SessionTopology
from topologies.session.events import UserMessage
from topologies.session.session_inputs.input_producer import SESSION_INPUT

from support.session_build import session_config
from support.text import varied_text
from long_session import run_long_session


class _Brief:
    name = "brief"
    respond = plain_respond_to

    def _reply(self, prompt: str) -> str:
        return "ok"


def _record(
    root: Path, *, window: int, max_output_tokens: int, seed: str, turns: int
) -> list[dict[str, Any]]:
    for index in range(turns):
        message = UserMessage(
            text=f"turn {index}", turn_index=index, assembled_prompt="", slash_source="chat"
        )
        topology = SessionTopology(
            config=session_config(
                driver=_Brief(),
                driver_name="brief",
                context_window=window,
                max_output_tokens=max_output_tokens,
                seed=seed,
                tools={},
                session_id="s_window",
                workspace_path=str(root.parent),
                first_turn_user_message=message if index == 0 else None,
            )
        )
        asyncio.run(
            topology.run(root, name="session", persistent=True)
            if index == 0
            else topology.resume(root, Initial(SESSION_INPUT, message))
        )
    return list(read_record(root, resolve_blobs=True))


def test_a_transcript_within_the_window_less_the_reply_records_no_compaction(
    tmp_path: Path,
) -> None:
    events = _record(
        tmp_path / "record",
        window=10_000,
        max_output_tokens=1_000,
        seed=varied_text(24000),
        turns=3,
    )
    sent = [e["payload"]["total_tokens"] for e in events if e["kind"] == "PromptComposed"]
    assert 10_000 * 0.6 < max(sent) <= 10_000 - 1_000, sent
    assert [e for e in events if e["kind"] == "TranscriptCompacted"] == []


def test_a_head_over_the_limit_drops_the_first_turn_at_the_second_and_says_so(
    tmp_path: Path,
) -> None:
    window = 4096
    events = _record(
        tmp_path / "record",
        window=window,
        max_output_tokens=2_048,
        seed=varied_text(24000),
        turns=2,
    )
    opened = [e["seq"] for e in events if e["kind"] == "UserMessage"]
    (compacted,) = [e["payload"] for e in events if e["kind"] == "TranscriptCompacted"]
    assert compacted["dropped_seq_range"] == [opened[0], opened[1] - 1]
    assert compacted["kept_seq_start"] == opened[1]
    assert compacted["tokens_before"] > window - 2_048


def test_every_compaction_of_a_long_session_passes_the_limit(tmp_path: Path) -> None:
    root = tmp_path / "record"
    run_long_session(root)
    events = list(read_record(root))
    cuts = [e["payload"] for e in events if e["kind"] == "TranscriptCompacted"]
    assert cuts and all(cut["tokens_before"] > 8_192 - 2_048 for cut in cuts), cuts
