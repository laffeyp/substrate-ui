# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A `TranscriptCompacted` at a session's second turn is true exactly when the head alone is over
the window's budget."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

from substrate import Initial, Runtime, read_record
from substrate_testing.responders import plain_respond_to
from topologies.session.topology import SessionTopology
from topologies.session.events import UserMessage
from topologies.session.session_inputs.input_producer import SESSION_INPUT

from support.session_build import session_config
from support.text import varied_text


class _Brief:
    name = "brief"
    respond = plain_respond_to

    def _reply(self, prompt: str) -> str:
        return "ok"


def _record(root: Path, *, window: int, seed: str, turns: int) -> list[dict[str, Any]]:
    for index in range(turns):
        message = UserMessage(
            text=f"turn {index}", turn_index=index, assembled_prompt="", slash_source="chat"
        )
        topology = SessionTopology(
            config=session_config(
                driver=_Brief(),
                driver_name="brief",
                driver_context_tokens=window,
                seed=seed,
                tools={},
                session_id="s_window",
                workspace_path=str(root.parent),
                first_turn_user_message=message if index == 0 else None,
            )
        )
        runtime = Runtime(root, persistent=True)
        asyncio.run(
            runtime.run(topology, name="session")
            if index == 0
            else runtime.resume_with(topology, Initial(SESSION_INPUT, message))
        )
    return list(read_record(root, resolve_blobs=True))


def test_a_head_that_fits_the_window_records_no_compaction(tmp_path: Path) -> None:
    events = _record(tmp_path / "record", window=100_000, seed="SEED", turns=3)
    assert [e for e in events if e["kind"] == "TranscriptCompacted"] == []


def test_a_head_over_the_budget_drops_the_first_turn_at_the_second_and_says_so(
    tmp_path: Path,
) -> None:
    window = 4096
    events = _record(tmp_path / "record", window=window, seed=varied_text(24000), turns=2)
    opened = [e["seq"] for e in events if e["kind"] == "UserMessage"]
    (compacted,) = [e["payload"] for e in events if e["kind"] == "TranscriptCompacted"]
    assert compacted["dropped_seq_range"] == [opened[0], opened[1] - 1]
    assert compacted["kept_seq_start"] == opened[1]
    assert compacted["tokens_before"] > int(window * 0.6)
