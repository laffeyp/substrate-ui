# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Compaction with an Ollama model that is given tools: the tool list is counted as part of the
prompt, so what the model reports never inflates the rest, and no request is lost to one output."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import pytest

from substrate import Initial, Runtime, read_record
from substrate_language_models.ollama.responder import OllamaResponder
from substrate_language_models.token_count import count_tokens
from substrate_tools.tool import Tool, ToolContext
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from topologies.session.session_inputs.input_producer import SESSION_INPUT

from support.session_build import session_config
from support.text import varied_text

OUTPUT = varied_text(12_000)
WINDOW = 12_000


def _read(arguments: list[object], context: ToolContext | None = None) -> str:
    return f"OUT-{arguments[0] if arguments else 0} {OUTPUT}"


TOOLS = {
    name: Tool(
        name,
        f"{name}(i) -> a long text. {varied_text(900)}",
        True,
        _read,
        schema={"type": "object", "properties": {"i": {"type": "integer"}}, "required": ["i"]},
    )
    for name in ("read", "search", "fetch")
}


class CountingOllama(OllamaResponder):
    def __init__(self, calls_a_turn: int) -> None:
        super().__init__("counts-what-it-is-sent")
        self.calls_a_turn = calls_a_turn

    async def astream_chat(
        self,
        prompt: str,
        tools: list[dict[str, object]] | None = None,
        system: str = "",
        images: tuple[str, ...] = (),
    ) -> AsyncIterator[dict[str, object]]:
        sent = count_tokens(prompt) + count_tokens(system) + count_tokens(json.dumps(tools or []))
        done = prompt[prompt.rfind("USER:") :].count("RESULT")
        message: dict[str, object] = {"content": "noted"}
        if "READ" in prompt[prompt.rfind("USER:") :] and done < self.calls_a_turn:
            message = {
                "content": "",
                "tool_calls": [{"function": {"name": "read", "arguments": {"i": done}}}],
            }
        yield {
            "message": message,
            "done": True,
            "done_reason": "stop",
            "prompt_eval_count": sent,
            "eval_count": 1,
        }


def _session(root: Path, requests: list[str], calls_a_turn: int) -> list[dict[str, Any]]:
    for index, text in enumerate(requests):
        message = UserMessage(text=text, turn_index=index, assembled_prompt="", slash_source="chat")
        topology = SessionTopology(
            config=session_config(
                driver=CountingOllama(calls_a_turn),
                driver_name="counts-what-it-is-sent",
                driver_context_tokens=WINDOW,
                seed="SEED",
                tools=dict(TOOLS),
                session_id="s_counts_tools",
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


def _payloads(events: list[dict[str, Any]], kind: str) -> list[dict[str, Any]]:
    return [event["payload"] for event in events if event["kind"] == kind]


def test_an_output_that_fits_causes_no_compaction(tmp_path: Path) -> None:
    events = _session(tmp_path / "record", ["PELICAN-42", "READ once"], calls_a_turn=1)
    reported = [reply["usage"]["prompt_tokens"] for reply in _payloads(events, "ModelReply")]
    assert max(reported) < WINDOW * 0.6
    assert _payloads(events, "TranscriptCompacted") == []


def test_outputs_that_do_not_fit_clear_and_every_request_stays(tmp_path: Path) -> None:
    requests = ["PELICAN-42", "READ twice", "what was the code word"]
    events = _session(tmp_path / "record", requests, calls_a_turn=2)
    cuts = _payloads(events, "TranscriptCompacted")
    assert cuts and all(cut["dropped_seq_range"] is None for cut in cuts), cuts
    for prompt in _payloads(events, "PromptComposed")[-1:]:
        assert all(request in prompt["text"] for request in requests)
        assert "[cleared: read" in prompt["text"]


@pytest.mark.parametrize("turns", [4, 10])
def test_the_count_stays_true_as_the_session_grows(tmp_path: Path, turns: int) -> None:
    requests = ["PELICAN-42", *[f"READ for request {i}" for i in range(turns)]]
    events = _session(tmp_path / "record", requests, calls_a_turn=2)
    cuts = _payloads(events, "TranscriptCompacted")
    assert cuts and all(cut["dropped_seq_range"] is None for cut in cuts), cuts
    assert all(cut["token_scale"] < 1.1 for cut in cuts), [cut["token_scale"] for cut in cuts]
    last = _payloads(events, "PromptComposed")[-1]["text"]
    assert all(request in last for request in requests)
    reported = [reply["usage"]["prompt_tokens"] for reply in _payloads(events, "ModelReply")]
    assert max(reported) < WINDOW
