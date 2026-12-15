# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""One turn of a session written to a record, by a driver the test supplies."""

from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any

from substrate import Runtime
from topologies.session.events import UserMessage
from topologies.session.topology_definition import session_topology
from support.session_build import session_config


def run_turn(
    root: Path,
    driver: Any,
    text: str,
    turn_index: int,
    *,
    session_id: str,
    slash_source: str = "chat",
    **settings: Any,
) -> None:
    message = UserMessage(
        text=text, turn_index=turn_index, assembled_prompt="", slash_source=slash_source
    )
    topology = session_topology(
        config=session_config(
            driver=driver,
            driver_name=driver.name,
            driver_context_tokens=100_000,
            seed="SEED",
            tools={},
            session_id=session_id,
            workspace_path=str(root.parent),
            first_turn_user_message=message if turn_index == 0 else None,
            **settings,
        )
    )
    runtime = Runtime(root, persistent=True)
    if turn_index == 0:
        asyncio.run(runtime.run(topology, name="session"))
    else:
        asyncio.run(runtime.resume(topology, resume_event=message))
