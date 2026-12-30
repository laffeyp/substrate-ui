# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that what the provider's prompt holds beyond Substrate's count of it comes off the
transcript limit, with the head."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

from substrate import read_record
from substrate_language_models.command_line.responder import CommandLineResponder
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from substrate_language_models.token_count import count_tokens
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from substrate_testing.claude_token_texts import CODE, PROSE, SEED
from support.session_build import session_config
from support.registry_build import make_registry
from substrate import Topology

FAKE_CLAUDE = """
import json, sys
data = sys.stdin.read()
usage = {"input_tokens": len(data), "cache_creation_input_tokens": 0, "cache_read_input_tokens": 0, "output_tokens": 1}
print(json.dumps({"type": "assistant", "message": {"content": [{"type": "text", "text": "ok"}], "usage": usage}}))
print(json.dumps({"type": "result", "result": "ok", "usage": usage}))
"""


def _claude_session(
    tmp_path: Path, sid: str, limit: int, seed: str, messages: tuple[str, ...]
) -> list[dict[str, Any]]:
    script = tmp_path / "fake_claude.py"
    script.write_text(FAKE_CLAUDE, encoding="utf-8")
    driver = CommandLineResponder(
        [sys.executable, str(script)], name="claude", stream_format="claude-stream-json"
    )

    def factory(
        manifest: SessionManifest, first_turn_user_message: UserMessage | None = None
    ) -> Topology:
        return SessionTopology(
            config=session_config(
                driver=driver,
                driver_name="claude",
                context_window=2 * limit,
                max_output_tokens=limit,
                seed=seed,
                tools={},
                turn_max_steps=4,
                session_id=manifest.session_id,
                workspace_path=manifest.workspace,
                first_turn_user_message=first_turn_user_message,
            )
        )

    reg = make_registry(base=tmp_path / "sessions", session_topology_factory=factory)
    manifest = reg.catalog.create(
        session_id=sid,
        name=None,
        driver="claude",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed=seed,
        make_repository=False,
    )
    for text in messages:

        def build(_m: SessionManifest, _root: Path, text: str = text) -> UserMessage:
            return UserMessage(
                text=text,
                turn_index=reg.turn_queue.next_turn_index(sid),
                assembled_prompt=text,
                slash_source="user",
            )

        reg.dispatcher.turn_sync(sid, resume_event_builder=build)
    return list(read_record(manifest.record_root, resolve_blobs=True))


def _first_extra(events: list[dict[str, Any]]) -> int:
    counted = next(e["payload"]["total_tokens"] for e in events if e["kind"] == "PromptComposed")
    usage = next(e["payload"]["usage"] for e in events if e["kind"] == "ModelReply")
    return usage["first_call_prompt_tokens"] - counted


def test_the_extra_of_the_reported_prompt_comes_off_the_limit(tmp_path: Path) -> None:
    events = _claude_session(tmp_path, "s_00000000000000f1", 1200, "", (CODE, CODE))
    (cut,) = [e["payload"] for e in events if e["kind"] == "TranscriptCompacted"]
    assert cut["dropped_seq_range"] is not None
    assert cut["tokens_after"] <= 1200 - _first_extra(events) < cut["tokens_before"] <= 1200
    prompts = [e["payload"] for e in events if e["kind"] == "PromptComposed"]
    assert prompts[-1]["text"].count("return x + 1") == 40
    assert prompts[-1]["total_tokens"] == count_tokens(prompts[-1]["system"]) + count_tokens(
        prompts[-1]["text"]
    )


def test_the_head_comes_off_the_limit_with_the_extra(tmp_path: Path) -> None:
    events = _claude_session(tmp_path, "s_00000000000000f2", 2700, SEED, (PROSE, "hi"))
    (cut,) = [e["payload"] for e in events if e["kind"] == "TranscriptCompacted"]
    assert cut["dropped_seq_range"] is not None
    beyond = cut["tokens_before"] + _first_extra(events)
    assert beyond - count_tokens(SEED) <= 2700 < beyond
    last = [e["payload"]["text"] for e in events if e["kind"] == "PromptComposed"][-1]
    assert "alpha alpha" not in last and "USER: hi" in last
