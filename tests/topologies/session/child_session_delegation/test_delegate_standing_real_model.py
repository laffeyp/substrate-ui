# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A live model delegates to a named session, which answers on its own record and remembers the
first call on the second. The caller's model decides to name the session, so a run can fail for
no fault of the code; `test_delegate_via_standing_session.py` proves the wiring with scripted
calls."""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_records.session_record import turn_replies
from substrate import Initial, Runtime, Topology, read_record
from substrate_language_models.ollama.responder import OllamaResponder
from support.live_models import require_models
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from topologies.session.child_session_delegation.delegate_tool import make_delegate
from topologies.session.session_inputs.input_producer import SESSION_INPUT
from topologies.session.session_management.sessions import Sessions
from support.session_build import session_config
from support.registry_build import delegate_owners, make_registry
from support.record_frames import frames_of_kind
from support.record_frames import read_frames
from support.session_turns import last_reply

pytestmark = pytest.mark.realmodel

_REVIEWER_DRIVER = "qwen2.5:7b-instruct"
_PARENT_DRIVER = "kimi-k2.7-code:cloud"

_REVIEWER_SEED = (
    "Your name is REVIEWER-42. This is your permanent identity. "
    "Whenever anyone asks your name, reply with EXACTLY: REVIEWER-42. "
    "No punctuation, no explanation."
)

_PARENT_SYSTEM = (
    "You have access to the `delegate` tool. When the user asks "
    "you to route work to a named standing session, use delegate "
    "with the child_session_name kwarg set to that name."
)
_FIRST_REQUEST = (
    "Delegate to the standing session called 'reviewer'. "
    "Ask it: 'what is your name?'. Then quote exactly what "
    "the reviewer said."
)
_SECOND_REQUEST = (
    "Delegate to the same 'reviewer' standing session again. "
    "Ask it: 'remind me — what is your name, and what is 2 + 2?' "
    "Quote exactly what it said."
)


def _reviewer_factory(
    tmp_path: Path,
) -> Callable[[Any, Any], Callable[..., Topology]]:
    reviewer_ws = tmp_path / "reviewer_workspace"
    reviewer_ws.mkdir(parents=True, exist_ok=True)

    def factory(
        manifest: SessionManifest | None, first_turn_user_message: UserMessage | None = None
    ) -> Topology:
        del manifest, first_turn_user_message
        return SessionTopology(
            config=session_config(
                driver=OllamaResponder(_REVIEWER_DRIVER, max_tokens=32, temperature=0),
                driver_name=_REVIEWER_DRIVER,
                driver_context_tokens=8192,
                seed=_REVIEWER_SEED,
                tools={},
                turn_max_steps=2,
                session_id="s_reviewer",
                workspace_path=str(reviewer_ws),
            )
        )

    return factory


def _message(text: str, turn: int, source: str) -> UserMessage:
    return UserMessage(text=text, turn_index=turn, assembled_prompt=text, slash_source=source)


async def _open_reviewer(registry: Sessions, factory: Callable[..., Topology], ws: str) -> Path:
    manifest = registry.catalog.create(
        session_id="s_reviewer",
        name="reviewer",
        driver=_REVIEWER_DRIVER,
        workspace=ws,
        workspace_shape="flat",
        bundle=None,
        seed=_REVIEWER_SEED,
    )
    record = Path(manifest.record_root)
    question = _message("what is your name?", 0, "chat")
    await Runtime(record, persistent=True).resume_with(
        factory(None), Initial(SESSION_INPUT, question)
    )
    replies = turn_replies(read_record(record))
    assert replies, "reviewer must reply on its first turn"
    assert "REVIEWER-42" in replies[-1][1], (
        f"reviewer's own first-turn answer must carry its identity; got {replies[-1][1]!r}"
    )
    return record


def _parent_topology(registry: Sessions, workspace: Path) -> Topology:
    delegate = make_delegate(**delegate_owners(registry), parent_session_id="s_parent")
    return SessionTopology(
        config=session_config(
            driver=OllamaResponder(
                _PARENT_DRIVER, max_tokens=200, temperature=0, system=_PARENT_SYSTEM
            ),
            driver_name=_PARENT_DRIVER,
            driver_context_tokens=8192,
            tools={"delegate": delegate},
            max_turns=8,
            turn_max_steps=4,
            session_id="s_parent",
            workspace_path=str(workspace),
            first_turn_user_message=_message(_FIRST_REQUEST, 0, "test"),
        )
    )


def _answers_of_the_reviewer(record: Path) -> list[dict[str, Any]]:
    outputs = [
        result["payload"].get("output")
        for result in frames_of_kind(read_frames(record), "ToolResult")
        if result["payload"].get("ok") is True
    ]
    return [
        output
        for output in outputs
        if isinstance(output, dict) and str(output.get("via", "")).startswith("standing_session:")
    ]


def _assert_it_came_from_the_reviewer(output: dict[str, Any], reviewer: Path) -> None:
    assert output["via"] == "standing_session:reviewer", output
    assert Path(output["child_root"]) == reviewer, output
    assert "REVIEWER-42" in output["answer"], (
        f"the delegate's result must carry the reviewer's answer; got {output['answer']!r}"
    )


def _messages_of(record: Path) -> list[dict[str, Any]]:
    return [event["payload"] for event in frames_of_kind(read_frames(record), "UserMessage")]


@pytest.mark.asyncio
@pytest.mark.timeout(180)
async def test_live_standing_reviewer_answers_and_parent_quotes(tmp_path: Path) -> None:
    require_models(_REVIEWER_DRIVER, _PARENT_DRIVER)
    (tmp_path / "sessions").mkdir()
    (tmp_path / "parent_workspace").mkdir()
    factory = _reviewer_factory(tmp_path)
    registry = make_registry(base=tmp_path / "sessions", session_topology_factory=factory)
    reviewer = await _open_reviewer(registry, factory, str(tmp_path / "reviewer_workspace"))
    parent, topology = (
        tmp_path / "parent_record",
        _parent_topology(registry, tmp_path / "parent_workspace"),
    )

    result = await topology.run(parent, persistent=True)

    assert result.status == "paused", f"parent expected paused, got {result.status}"
    called = [c["payload"].get("tool") for c in frames_of_kind(read_frames(parent), "ToolCall")]
    assert "delegate" in called, f"parent did not call delegate; tools called: {called}"
    first_answers = _answers_of_the_reviewer(parent)
    assert first_answers, "no successful standing_session delegate result"
    _assert_it_came_from_the_reviewer(first_answers[0], reviewer)
    asked = _messages_of(reviewer)
    assert len(asked) >= 2, f"reviewer must have a second UserMessage; got {len(asked)}"
    assert asked[-1]["slash_source"] == "delegate", asked[-1]
    assert "name" in asked[-1]["text"].lower(), asked[-1]
    assert "REVIEWER-42" in last_reply(read_frames(parent))

    second = Initial(SESSION_INPUT, _message(_SECOND_REQUEST, 1, "test"))
    result = await Runtime(parent, persistent=True).resume_with(topology, second)

    assert result.status == "paused", f"parent turn 2 expected paused, got {result.status}"
    second_answers = _answers_of_the_reviewer(parent)[len(first_answers) :]
    assert second_answers, "parent turn 2 must add a standing-session delegate call"
    _assert_it_came_from_the_reviewer(second_answers[0], reviewer)
    assert "4" in second_answers[0]["answer"], second_answers[0]
    asked_by_the_end = _messages_of(reviewer)
    assert len(asked_by_the_end) > len(asked), "the reviewer's record must grow between turns"
    delegated = [m for m in asked_by_the_end if m.get("slash_source") == "delegate"]
    assert len(delegated) >= 2, f"expected 2 delegated messages or more; got {len(delegated)}"
    reply = last_reply(read_frames(parent))
    assert "REVIEWER-42" in reply and "4" in reply, reply
