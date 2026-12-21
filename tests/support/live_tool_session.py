# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session in which a live model is given tools and asked to call the right one."""

from __future__ import annotations

from pathlib import Path

from substrate_language_models.ollama.responder import OllamaResponder
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from support.session_build import session_config
from substrate import Topology

DRIVER = "qwen2.5:7b-instruct"


def open_tool_session(*, tmp_path: Path, tools: dict, first_text: str) -> tuple[Path, Topology]:
    workspace = tmp_path / "workspace"
    workspace.mkdir(parents=True, exist_ok=True)
    return workspace, SessionTopology(
        config=session_config(
            seed="",
            driver=OllamaResponder(
                DRIVER,
                max_tokens=220,
                temperature=0,
                system="You have access to tools. Call the RIGHT one. Do EXACTLY what the user asks.",
            ),
            driver_name=DRIVER,
            driver_context_tokens=8192,
            tools=tools,
            max_turns=6,
            turn_max_steps=4,
            session_id="s_spawn_test",
            workspace_path=str(workspace),
            first_turn_user_message=UserMessage(
                text=first_text, turn_index=0, assembled_prompt=first_text, slash_source="test"
            ),
        )
    )
