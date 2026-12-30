# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a session on an Ollama model that declares no tools has none and records why, that
any other Ollama model keeps its tools, and that a change of model mid-session records it for the
new one."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
import server
from support.record_frames import frames_of_kind, read_frames
from support.served_ollama import served_ollama

from topologies.session.events import UserMessage

_MODEL = "stand-in:8b"


def _one_turn(
    app: server.App,
    workspace: Path,
    monkeypatch: pytest.MonkeyPatch,
    capabilities: tuple[str, ...],
) -> tuple[dict[str, Any], dict[str, Any]]:
    manifest = app.sessions.catalog.create(
        session_id="s_tools",
        name=None,
        driver=_MODEL,
        workspace=str(workspace),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )
    hello = UserMessage(text="hello", turn_index=0, assembled_prompt="", slash_source=None)
    with served_ollama(monkeypatch, 131_072, capabilities) as recorded:
        app.sessions.dispatcher.turn_sync("s_tools", hello)
    started = frames_of_kind(read_frames(Path(manifest.record_root)), "SessionStarted")
    return started[0]["payload"], recorded[0]


def test_a_model_that_declares_no_tools_is_sent_none_and_the_session_says_why(
    app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    started, sent = _one_turn(app, tmp_path, monkeypatch, ("completion", "vision"))

    assert started["tool_suite"] == []
    assert started["tools_withheld"] == (
        f"{_MODEL} declares no tools in Ollama's /api/show (capabilities: completion, vision)"
    )
    assert "tools" not in sent


@pytest.mark.parametrize("capabilities", [("completion", "tools"), ()])
def test_a_model_that_declares_tools_or_nothing_keeps_its_tools(
    capabilities: tuple[str, ...],
    app: server.App,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    started, sent = _one_turn(app, tmp_path, monkeypatch, capabilities)

    assert "bash" in started["tool_suite"]
    assert started["tools_withheld"] == ""
    assert sent["tools"]


def test_a_change_of_model_records_whether_the_new_one_takes_tools(
    app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    manifest = app.sessions.catalog.create(
        session_id="s_switch",
        name=None,
        driver="deterministic",
        workspace=str(tmp_path),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )

    def turn(index: int, driver: str) -> None:
        app.sessions.catalog.update("s_switch", driver=driver)
        said = UserMessage(text="hi", turn_index=index, assembled_prompt="", slash_source=None)
        app.sessions.dispatcher.turn_sync("s_switch", said)

    with served_ollama(monkeypatch, 131_072, ("completion",)) as recorded:
        turn(0, "deterministic")
        turn(1, _MODEL)
        turn(2, "deterministic")

    frames = read_frames(Path(manifest.record_root))
    changed = [e["payload"] for e in frames_of_kind(frames, "SessionChanged")]
    assert [(c["new"], c.get("tools_withheld", "")) for c in changed if c["field"] == "driver"] == [
        (_MODEL, f"{_MODEL} declares no tools in Ollama's /api/show (capabilities: completion)"),
        ("deterministic", ""),
    ]
    assert "tools" not in recorded[0]


def test_the_prompt_after_a_change_of_model_describes_the_tools_that_call_is_sent(
    app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    manifest = app.sessions.catalog.create(
        session_id="s_prompt",
        name=None,
        driver="deterministic",
        workspace=str(tmp_path),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )

    def turn(index: int, driver: str) -> None:
        app.sessions.catalog.update("s_prompt", driver=driver)
        said = UserMessage(text="hi", turn_index=index, assembled_prompt="", slash_source=None)
        app.sessions.dispatcher.turn_sync("s_prompt", said)

    with served_ollama(monkeypatch, 131_072, ("completion",)):
        turn(0, "deterministic")
        turn(1, _MODEL)
        turn(2, "deterministic")

    frames = read_frames(Path(manifest.record_root))
    fragments = [e["payload"] for e in frames_of_kind(frames, "PromptFragment")]
    described = next(f["text"] for f in fragments if f["source"] == "tools_suite")
    prompts = [e["payload"] for e in frames_of_kind(frames, "PromptComposed")]
    held = [described in prompt["system"] + prompt["text"] for prompt in prompts]
    assert held == [True, False, True]
