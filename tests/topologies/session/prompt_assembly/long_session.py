# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session whose messages and replies outgrow a window of 8,192 tokens in twenty turns."""

from __future__ import annotations

import asyncio
from pathlib import Path

from substrate import Initial
from substrate_testing.responders import plain_respond_to
from support.session_build import session_config
from topologies.session.events import UserMessage
from topologies.session.session_inputs.input_producer import SESSION_INPUT
from topologies.session.topology import SessionTopology

TURNS = 20


class LongReplies:
    name = "echo"
    respond = plain_respond_to

    def _reply(self, prompt: str) -> str:
        return "a reply " + "word " * 200


def run_long_session(root: Path) -> None:
    for turn in range(TURNS):
        message = UserMessage(
            text=f"turn {turn} " + "word " * 100,
            turn_index=turn,
            assembled_prompt="",
            slash_source="chat",
        )
        topology = SessionTopology(
            config=session_config(
                driver=LongReplies(),
                driver_name="echo",
                driver_context_tokens=8_192,
                seed="SEED",
                tools={},
                session_id="s_long",
                workspace_path=str(root.parent),
                first_turn_user_message=message if turn == 0 else None,
            )
        )
        if turn == 0:
            asyncio.run(topology.run(root, name="session", persistent=True))
        else:
            asyncio.run(topology.resume(root, Initial(SESSION_INPUT, message)))
