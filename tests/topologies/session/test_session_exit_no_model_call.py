# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Ending messages finalise the scripted session without invoking the model.

Drain queued prompt and skill work before finalising so cancellation cannot hide an extra call.
"""

from __future__ import annotations

from pathlib import Path

import pytest
from msgspec.structs import replace

from substrate import Initial, Runtime, all_of, quiescence, read_record, threshold_count
from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate_language_models.model_call import ModelRequest, ModelResponse
from topologies.session.configuration import SessionConfig
from topologies.session.topology import SessionTopology
from topologies.session.session_vocabulary.controls import LengthPosition
from topologies.session.events import UserMessage
from topologies.session.session_vocabulary.kinds import CONTINUED_SLASH_SOURCE
from topologies.session.session_vocabulary.kinds import SessionEndReason
from topologies.session.session_vocabulary.kinds import SessionProducerKind
from topologies.session.session_inputs.input_producer import SESSION_INPUT
from support.session_build import session_config


class CountingResponder(DeterministicResponder):
    def __init__(self) -> None:
        super().__init__(seed=0)
        self.calls = 0

    async def respond(self, request: ModelRequest) -> ModelResponse:
        self.calls += 1
        return await super().respond(request)


def scripted_config(workspace: Path, driver: CountingResponder) -> SessionConfig:
    return session_config(
        driver=driver,
        tools={},
        session_id="ending-message",
        workspace_path=str(workspace),
        role_repo_root=workspace,
        length=LengthPosition.TERSE,
        first_turn_user_message=UserMessage(
            text="hello", turn_index=0, assembled_prompt="", slash_source="chat"
        ),
    )


@pytest.mark.parametrize(
    "message, source, max_turns, length, reason, precursor",
    [
        pytest.param(
            "/exit", "chat", 2, LengthPosition.TERSE, SessionEndReason.USER_EXIT, None, id="exit"
        ),
        pytest.param(
            "/exit",
            "chat",
            2,
            LengthPosition.FULL,
            SessionEndReason.USER_EXIT,
            SessionProducerKind.SESSION_PROMPT,
            id="settings-then-exit",
        ),
        pytest.param(
            "one too many",
            "chat",
            1,
            LengthPosition.TERSE,
            SessionEndReason.TURN_CAP,
            None,
            id="turn-cap",
        ),
        pytest.param(
            "/probe",
            "skill:probe",
            1,
            LengthPosition.TERSE,
            SessionEndReason.TURN_CAP,
            SessionProducerKind.SKILL_FRAGMENT,
            id="skill-cap",
        ),
        pytest.param(
            " /exit ",
            "chat",
            1,
            LengthPosition.TERSE,
            SessionEndReason.USER_EXIT,
            None,
            id="exit-at-cap",
        ),
    ],
)
async def test_ending_message_never_calls_the_model(
    tmp_path: Path,
    message: str,
    source: str,
    max_turns: int,
    length: LengthPosition,
    reason: SessionEndReason,
    precursor: SessionProducerKind | None,
) -> None:
    root = tmp_path / "record"
    skill = tmp_path / ".substrate" / "skills" / "probe" / "SKILL.md"
    skill.parent.mkdir(parents=True)
    skill.write_text("Use only for the scripted session test.\n", encoding="utf-8")
    driver = CountingResponder()
    config = replace(scripted_config(tmp_path, driver), max_turns=max_turns)

    opened = await Runtime(root, persistent=True).run(SessionTopology(config))
    assert opened.status == "paused"
    assert driver.calls == 1
    assert any(event["kind"] == "ModelReply" for event in read_record(root))

    ending = UserMessage(text=message, turn_index=1, assembled_prompt="", slash_source=source)
    result = await Runtime(root, persistent=True).resume_with(
        SessionTopology(
            replace(
                config,
                length=length,
                first_turn_user_message=None,
                termination=all_of(threshold_count("SessionEnded", 1), quiescence()),
            )
        ),
        Initial(SESSION_INPUT, ending),
    )
    events = list(read_record(root))
    opening_index, ending_index = (
        index for index, event in enumerate(events) if event["kind"] == "UserMessage"
    )
    assert events[opening_index]["payload"]["text"] == "hello"
    assert events[ending_index]["payload"]["text"] == message
    following = events[ending_index + 1 :]
    assert result.status == "finalised"
    assert all(event["kind"] != "SessionWarning" for event in events)
    assert following[-1]["kind"] == "substrate.RunFinalised"
    if precursor is not None:
        assert precursor in [
            event["payload"]["producer"]["kind"]
            for event in following
            if event["kind"] == "substrate.ProducerCompleted"
        ]
    reasons = [event["payload"]["reason"] for event in following if event["kind"] == "SessionEnded"]
    assert (driver.calls, reasons) == (1, [reason.value])
    assert not [
        event
        for event in following
        if event["kind"] in ("PromptComposed", "ModelReply")
        or (
            event["kind"] == "substrate.ProducerStarted"
            and event["payload"]["producer"]["kind"] == SessionProducerKind.MODEL
        )
    ]


async def test_imported_exit_leaves_the_first_live_turn_available(tmp_path: Path) -> None:
    root = tmp_path / "record"
    driver = CountingResponder()
    config = replace(
        scripted_config(tmp_path, driver),
        max_turns=1,
        continued_session={"turns": [{"kind": "UserMessage", "payload": {"text": "/exit"}}]},
    )

    result = await Runtime(root, persistent=True).run(SessionTopology(config))

    events = list(read_record(root))
    messages = [event["payload"] for event in events if event["kind"] == "UserMessage"]
    assert [(message["text"], message["slash_source"]) for message in messages] == [
        ("/exit", CONTINUED_SLASH_SOURCE),
        ("hello", "chat"),
    ]
    assert result.status == "paused"
    assert driver.calls == 1
    assert [
        event["payload"]["turn_index"] for event in events if event["kind"] == "ModelReply"
    ] == [0]
    assert all(event["kind"] != "SessionEnded" for event in events)
