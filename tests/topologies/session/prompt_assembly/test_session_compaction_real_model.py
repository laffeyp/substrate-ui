# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A live model with a window of 2,048 tokens talks until its history no longer fits: each cut is
recorded, every later turn gets a reply, no model step fails, and every prompt fits by the
session's count and by Ollama's own."""

from __future__ import annotations

from collections.abc import AsyncIterator
from pathlib import Path
from typing import Any

import pytest

from substrate import Initial, Runtime, read_record
from substrate_language_models.ollama.responder import OllamaResponder
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from topologies.session.prompt_assembly.model_prompt import TURN_EVENT_KINDS
from topologies.session.prompt_assembly.model_prompt import compose_model_prompt
from topologies.session.session_inputs.input_producer import SESSION_INPUT
from support.session_build import session_config
import json
from support.live_models import require_models
from substrate import Topology

pytestmark = pytest.mark.realmodel

_MODEL = "qwen2.5:7b-instruct"
_WINDOW = 2048
_MAX_TURNS = 30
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


OBSERVED: list[dict[str, Any]] = []


class _Observed(OllamaResponder):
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
                OBSERVED.append(
                    {
                        "num_ctx": payload["options"]["num_ctx"],  # type: ignore[index]
                        "num_predict": payload["options"].get("num_predict"),  # type: ignore[union-attr]
                        "prompt_chars": len(prompt),
                        "prompt_eval_count": chunk.get("prompt_eval_count"),
                        "eval_count": chunk.get("eval_count"),
                        "done_reason": chunk.get("done_reason"),
                    }
                )
            yield chunk


def _topology(first: UserMessage | None, workspace: Path) -> Topology:
    return SessionTopology(
        config=session_config(
            driver=_Observed(_MODEL, num_ctx=_WINDOW, max_tokens=800, temperature=0),
            driver_name=_MODEL,
            driver_context_tokens=_WINDOW,
            seed="You are a helpful assistant.",
            tools={},
            session_id="s_live_compaction",
            workspace_path=str(workspace),
            first_turn_user_message=first,
        )
    )


def _turn_text(i: int) -> str:
    return f"In four or five sentences, explain {_TOPICS[i % len(_TOPICS)]}."


@pytest.mark.timeout(900)
async def test_live_compaction_fires_and_model_still_answers(tmp_path: Path) -> None:
    require_models(_MODEL)
    OBSERVED.clear()
    root = tmp_path / "record"
    workspace = tmp_path / "ws"
    workspace.mkdir()

    def _compactions() -> list[dict[str, Any]]:
        return [e for e in read_record(root) if e["kind"] == "TranscriptCompacted"]

    first = UserMessage(text=_turn_text(0), turn_index=0, assembled_prompt="", slash_source="test")
    result = await _topology(first, workspace).run(root, persistent=True)
    assert result.status == "paused", result.status
    turns_after_compaction = 0
    for i in range(1, _MAX_TURNS):
        message = UserMessage(
            text=_turn_text(i), turn_index=i, assembled_prompt="", slash_source="test"
        )
        result = await Runtime(root, persistent=True).resume_with(
            _topology(None, workspace), Initial(SESSION_INPUT, message)
        )
        assert result.status == "paused", f"turn {i + 1}: {result.status}"
        if _compactions():
            turns_after_compaction += 1
            if turns_after_compaction >= 3:
                break

    envelopes = list(read_record(root, resolve_blobs=True))
    compactions = [e for e in envelopes if e["kind"] == "TranscriptCompacted"]
    assert compactions, f"no TranscriptCompacted in {_MAX_TURNS} turns at a {_WINDOW}-token window"

    for env in compactions:
        p = env["payload"]
        lo, hi = p["dropped_seq_range"]
        assert lo <= hi < p["kept_seq_start"], p
        assert p["tokens_after"] < p["tokens_before"], p

    first_seq = compactions[0]["seq"]
    later_replies = [
        e["payload"]["text"]
        for e in envelopes
        if e["kind"] == "ModelReply" and e["seq"] > first_seq
    ]
    assert later_replies and all(t.strip() for t in later_replies), later_replies

    failures = [
        e
        for e in envelopes
        if e["kind"] == "substrate.ProducerFailed"
        and (e["payload"].get("producer") or {}).get("kind") == "model"
    ]
    assert not failures, failures

    sizes = [e["payload"]["total_tokens"] for e in envelopes if e["kind"] == "PromptComposed"]
    assert sizes and max(sizes) <= _WINDOW, sizes

    assert OBSERVED, "no Ollama call was observed"
    assert all(c["num_ctx"] == _WINDOW for c in OBSERVED), OBSERVED
    assert all(int(c["prompt_eval_count"] or 0) < _WINDOW for c in OBSERVED), OBSERVED
    first_call = OBSERVED[0]
    estimate = first_call["prompt_chars"] // 4
    print(
        f"first call: our estimate {estimate} tokens, Ollama read {first_call['prompt_eval_count']}"
    )
    print(
        "per call (Ollama prompt tokens, reply tokens):",
        [(c["prompt_eval_count"], c["eval_count"]) for c in OBSERVED],
    )

    fires = [
        e
        for e in envelopes
        if e["kind"] == "substrate.TriggerFired" and e["payload"].get("factory") == "model"
    ]
    prompts = [e["payload"]["text"] for e in envelopes if e["kind"] == "PromptComposed"]
    assert max(len(json.dumps(f["payload"].get("resolved_input"))) for f in fires) < 400
    for fire, prompt in zip(fires, prompts, strict=True):
        ticket = fire["payload"]["resolved_input"]["history_ref"]
        kept = [
            e
            for e in envelopes
            if ticket["from_seq"] <= e["seq"] <= ticket["to_seq"] and e["kind"] in TURN_EVENT_KINDS
        ]
        _system, base, _ = compose_model_prompt(
            history=kept, seed="You are a helpful assistant.", fragments=[]
        )
        assert prompt == base, (prompt[-200:], base[-200:])
