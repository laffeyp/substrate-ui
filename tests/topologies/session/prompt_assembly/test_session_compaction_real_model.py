# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A live model with a window of 2,048 tokens talks until its history no longer fits: each cut is
recorded, every later turn gets a reply, no model step fails, and every prompt fits by the
session's count and by Ollama's own."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import pytest

from substrate import Initial, Runtime, Topology
from substrate_language_models.ollama.responder import OllamaResponder
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from topologies.session.prompt_assembly.model_prompt import TURN_EVENT_KINDS
from topologies.session.prompt_assembly.model_prompt import compose_model_prompt
from topologies.session.session_inputs.input_producer import SESSION_INPUT
from support.session_build import session_config
from support.live_models import require_models
from support.record_frames import frames_of_kind
from support.record_frames import read_frames
from support.session_turns import record_events

pytestmark = pytest.mark.realmodel

_MODEL = "qwen2.5:7b-instruct"
_WINDOW = 2048
_MAX_OUTPUT_TOKENS = 800
_MAX_TURNS = 30
_TURNS_AFTER_A_CUT = 3
_SEED = "You are a helpful assistant."
_TOPICS = [
    "how bread rises",
    "why the sky is blue",
    "how a bicycle stays upright",
    "what a river delta is",
    "how bees make honey",
    "why ice floats",
    "how a compass works",
    "what causes tides",
    "how a camera lens focuses light",
    "why leaves change color in autumn",
    "how a refrigerator keeps food cold",
    "what makes a rainbow",
    "how sound travels through air",
    "why volcanoes erupt",
    "how a lighthouse warns ships",
]


class _Observed(OllamaResponder):
    def __init__(self) -> None:
        super().__init__(_MODEL, num_ctx=_WINDOW, max_tokens=_MAX_OUTPUT_TOKENS, temperature=0)
        self.observed: list[dict[str, Any]] = []

    async def astream_chat(
        self,
        prompt: str,
        tools: list[dict[str, object]] | None = None,
        system: str = "",
        images: tuple[str, ...] = (),
    ) -> AsyncIterator[dict[str, object]]:
        _headers, payload = self.chat_request(prompt, tools, system, images=images)
        async for chunk in super().astream_chat(prompt, tools, system, images=images):
            if chunk.get("done"):
                self.observed.append(
                    {
                        "num_ctx": payload["options"]["num_ctx"],  # type: ignore[index]
                        "prompt_chars": len(prompt),
                        "prompt_eval_count": chunk.get("prompt_eval_count"),
                        "eval_count": chunk.get("eval_count"),
                    }
                )
            yield chunk


def _topology(driver: _Observed, first: UserMessage | None, workspace: Path) -> Topology:
    return SessionTopology(
        config=session_config(
            driver=driver,
            driver_name=_MODEL,
            context_window=_WINDOW,
            max_output_tokens=_MAX_OUTPUT_TOKENS,
            seed=_SEED,
            tools={},
            session_id="s_live_compaction",
            workspace_path=str(workspace),
            first_turn_user_message=first,
        )
    )


def _turn_text(i: int) -> str:
    return f"In four or five sentences, explain {_TOPICS[i % len(_TOPICS)]}."


def _message(turn: int) -> UserMessage:
    return UserMessage(
        text=_turn_text(turn), turn_index=turn, assembled_prompt="", slash_source="test"
    )


async def _talk_past_the_first_cut(root: Path, workspace: Path, driver: _Observed) -> None:
    result = await _topology(driver, _message(0), workspace).run(root, persistent=True)
    assert result.status == "paused", result.status
    turns_after_the_cut = 0
    for turn in range(1, _MAX_TURNS):
        result = await Runtime(root, persistent=True).resume_with(
            _topology(driver, None, workspace), Initial(SESSION_INPUT, _message(turn))
        )
        assert result.status == "paused", f"turn {turn + 1}: {result.status}"
        turns_after_the_cut += bool(frames_of_kind(read_frames(root), "TranscriptCompacted"))
        if turns_after_the_cut >= _TURNS_AFTER_A_CUT:
            return


def _assert_each_cut_drops_the_oldest_turns(cuts: list[dict[str, Any]]) -> None:
    assert cuts, f"no TranscriptCompacted in {_MAX_TURNS} turns at a {_WINDOW}-token window"
    for cut in cuts:
        payload = cut["payload"]
        first, last = payload["dropped_seq_range"]
        assert first <= last < payload["kept_seq_start"], payload
        assert payload["tokens_after"] < payload["tokens_before"], payload


def _assert_every_later_turn_is_answered(events: list[dict[str, Any]], cut_seq: int) -> None:
    replies = [
        reply["payload"]["text"]
        for reply in frames_of_kind(events, "ModelReply")
        if reply["seq"] > cut_seq
    ]
    assert replies and all(text.strip() for text in replies), replies
    failures = [
        failure
        for failure in frames_of_kind(events, "substrate.ProducerFailed")
        if (failure["payload"].get("producer") or {}).get("kind") == "model"
    ]
    assert not failures, failures


def _assert_every_prompt_fits(events: list[dict[str, Any]], calls: list[dict[str, Any]]) -> None:
    sizes = [e["payload"]["total_tokens"] for e in frames_of_kind(events, "PromptComposed")]
    assert sizes and max(sizes) <= _WINDOW, sizes
    assert calls, "no Ollama call was observed"
    assert all(call["num_ctx"] == _WINDOW for call in calls), calls
    assert all(int(call["prompt_eval_count"] or 0) < _WINDOW for call in calls), calls


def _print_the_counts(calls: list[dict[str, Any]]) -> None:
    first_call = calls[0]
    estimate = first_call["prompt_chars"] // 4
    print(
        f"first call: our estimate {estimate} tokens, Ollama read {first_call['prompt_eval_count']}"
    )
    print(
        "per call (Ollama prompt tokens, reply tokens):",
        [(call["prompt_eval_count"], call["eval_count"]) for call in calls],
    )


def _assert_each_prompt_is_its_tickets(events: list[dict[str, Any]]) -> None:
    fires = [
        fire["payload"]
        for fire in frames_of_kind(events, "substrate.TriggerFired")
        if fire["payload"].get("factory") == "model"
    ]
    prompts = [e["payload"]["text"] for e in frames_of_kind(events, "PromptComposed")]
    assert max(len(json.dumps(fire.get("resolved_input"))) for fire in fires) < 400
    for fire, prompt in zip(fires, prompts, strict=True):
        ticket = fire["resolved_input"]["history_ref"]
        kept = [
            event
            for event in events
            if ticket["from_seq"] <= event["seq"] <= ticket["to_seq"]
            and event["kind"] in TURN_EVENT_KINDS
        ]
        _system, base, _ = compose_model_prompt(history=kept, seed=_SEED, fragments=[])
        assert prompt == base, (prompt[-200:], base[-200:])


@pytest.mark.timeout(900)
async def test_live_compaction_fires_and_model_still_answers(tmp_path: Path) -> None:
    require_models(_MODEL)
    root, workspace, driver = tmp_path / "record", tmp_path / "ws", _Observed()
    workspace.mkdir()

    await _talk_past_the_first_cut(root, workspace, driver)

    events = record_events(root)
    cuts = frames_of_kind(events, "TranscriptCompacted")
    _assert_each_cut_drops_the_oldest_turns(cuts)
    _assert_every_later_turn_is_answered(events, cuts[0]["seq"])
    _assert_every_prompt_fits(events, driver.observed)
    _print_the_counts(driver.observed)
    _assert_each_prompt_is_its_tickets(events)
