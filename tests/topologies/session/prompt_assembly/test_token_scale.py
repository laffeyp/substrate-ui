# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""K352: Substrate counts Claude's tokens (session vocabulary § AG).

The history window sized every prompt at four characters a token. A Claude Code session's prompt
of 2,337,585 characters counted 585,098 that way; Claude Code counted about 1,028,540 and refused
it. Now Anthropic's earlier published tokenizer counts every piece of text, and a session whose
driver speaks Claude Code's stream multiplies by 1.50, measured against Claude Code's exact counts
on code and prose. The head is counted at the same scale.
"""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

from substrate import read_record
from substrate_language_models.command_line.responder import CommandLineResponder
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from substrate_language_models.token_count import CLAUDE_FACTOR, count_tokens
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
    tmp_path: Path, sid: str, window: int, seed: str, messages: tuple[str, ...]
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
                driver_context_tokens=window,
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


def test_a_claude_session_compacts_at_the_measured_factor(tmp_path: Path) -> None:
    events = _claude_session(tmp_path, "s_00000000000000f1", 2000, "", (CODE, CODE))
    (cut,) = [e["payload"] for e in events if e["kind"] == "TranscriptCompacted"]
    assert cut["token_scale"] == CLAUDE_FACTOR and cut["dropped_seq_range"] is not None
    assert cut["tokens_after"] <= 1200 < cut["tokens_before"]
    prompts = [e["payload"] for e in events if e["kind"] == "PromptComposed"]
    assert prompts[-1]["text"].count("return x + 1") == 40
    assert prompts[-1]["total_tokens"] == count_tokens(prompts[-1]["system"]) + count_tokens(
        prompts[-1]["text"]
    )


def test_the_head_is_counted_at_the_same_scale(tmp_path: Path) -> None:
    events = _claude_session(tmp_path, "s_00000000000000f2", 2100, SEED, (PROSE, "hi"))
    (cut,) = [e["payload"] for e in events if e["kind"] == "TranscriptCompacted"]
    assert cut["dropped_seq_range"] is not None
    assert cut["tokens_after"] >= int(800 * CLAUDE_FACTOR)
    last = [e["payload"]["text"] for e in events if e["kind"] == "PromptComposed"][-1]
    assert "alpha alpha" not in last and "USER: hi" in last
