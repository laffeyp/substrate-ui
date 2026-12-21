# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks on a live model that each source of the prompt reaches it, by a word only that source
holds."""

from __future__ import annotations

import asyncio
from pathlib import Path

import pytest

from substrate import Runtime, read_record
from substrate_language_models.ollama.responder import OllamaResponder
from topologies.session.topology import SessionTopology
from substrate_tools.calculator import CALCULATOR
from support.session_build import session_config
from topologies.session.events import UserMessage
from support.live_models import require_models

_MODEL = "kimi-k2.6:cloud"
_TIMEOUT = 300.0


def _run_one_turn(
    tmp_path: Path,
    *,
    user_text: str,
    per_turn: str = "",
    role: str | None = None,
) -> list[dict]:
    require_models(_MODEL)

    async def _run() -> None:
        record_root = tmp_path / "ci"
        record_root.mkdir(parents=True)
        driver = OllamaResponder(model=_MODEL, timeout=_TIMEOUT)
        topology = SessionTopology(
            config=session_config(
                driver=driver,
                driver_name=_MODEL,
                driver_context_tokens=131072,
                tools=CALCULATOR,
                per_turn=per_turn,
                max_turns=2,
                turn_max_steps=2,
                session_id="s_realmodel_composition",
                workspace_path=str(tmp_path / "wsp"),
                first_turn_user_message=UserMessage(
                    text=user_text, turn_index=0, assembled_prompt="", slash_source="user"
                ),
                role=role,
            )
        )
        await Runtime(record_root).run(topology)

    asyncio.run(_run())
    return list(read_record(tmp_path / "ci"))


@pytest.mark.realmodel
def test_per_turn_fragment_reaches_the_driver(tmp_path: Path) -> None:
    envs = _run_one_turn(
        tmp_path,
        user_text="Say hello.",
        per_turn="IMPORTANT: end your reply with the exact string ZULU-7",
    )
    replies = [e for e in envs if e.get("kind") == "ModelReply"]
    assert replies, "no ModelReply on the record — the model never fired"
    text = replies[-1]["payload"].get("text", "")
    assert "ZULU-7" in text or "zulu-7" in text.lower(), (
        f"per_turn instruction missed by driver: reply text was {text!r}"
    )


@pytest.mark.realmodel
def test_composed_prompt_lands_on_record_with_per_turn(tmp_path: Path) -> None:
    envs = _run_one_turn(
        tmp_path,
        user_text="hi",
        per_turn="MARK_ALPHA_7",
    )
    composed = [e for e in envs if e.get("kind") == "PromptComposed"]
    assert len(composed) >= 1
    assert composed[0]["payload"]["text"].count("MARK_ALPHA_7") == 1
