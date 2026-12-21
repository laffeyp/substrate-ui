# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""K350: a harness driver's prompt is counted by what the model reports (§ S.5).

The history window prices a prompt at four characters per token, corrected by the driver's
reported count. A harness reports one total for all its calls in a turn, so the correction was
fixed at 1.0 for it; Claude Code's stream reports each call's whole input on its `assistant`
events, and the first call's is the prompt Substrate sent. The continued session of 2026-11-14 ran
at about 2.27 characters per token and passed Claude Code's 1,000,000-token limit while Substrate
counted 585,096.
"""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

from substrate import Event, read_record
from substrate_language_models.command_line.responder import CommandLineResponder
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from topologies.session.views.projections import TURN_HISTORY
from topologies.session.session_management.sessions import Sessions
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from support.session_build import session_config
from support.registry_build import make_registry
from substrate import Topology


def test_the_history_view_scales_by_the_first_call() -> None:
    view = TURN_HISTORY.for_new_run()
    view.update(
        Event(
            seq=1,
            kind="PromptComposed",
            schema="",
            producer=None,
            t=0.0,
            payload={"total_tokens": 1000},
        )
    )
    view.update(
        Event(
            seq=2,
            schema="",
            producer=None,
            t=0.0,
            kind="ModelReply",
            payload={
                "usage": {
                    "estimated": False,
                    "prompt_tokens": 50_000,
                    "first_call_prompt_tokens": 2000,
                }
            },
        )
    )
    state = view.value()
    assert state.first_call_scale == 2.0
    assert (state.reported_tokens, state.counted_tokens) == (50_000, 1000)


FAKE_HARNESS = """
import json, sys
data = sys.stdin.read()
# About two characters a token, as code and tool output run, against Substrate's four.
usage = {"input_tokens": len(data) // 2, "cache_creation_input_tokens": 0, "cache_read_input_tokens": 0, "output_tokens": 3}
print(json.dumps({"type": "assistant", "message": {"content": [{"type": "text", "text": "ok"}], "usage": usage}}))
print(json.dumps({"type": "result", "result": "ok", "usage": dict(usage, input_tokens=len(data))}))
"""


def _registry(tmp_path: Path, driver: CommandLineResponder) -> Sessions:
    def factory(
        manifest: SessionManifest, first_turn_user_message: UserMessage | None = None
    ) -> Topology:
        return SessionTopology(
            config=session_config(
                driver=driver,
                driver_name="claude",
                driver_context_tokens=1000,
                tools={},
                turn_max_steps=4,
                session_id=manifest.session_id,
                workspace_path=manifest.workspace,
                first_turn_user_message=first_turn_user_message,
            )
        )

    return make_registry(base=tmp_path / "sessions", session_topology_factory=factory)


REPORTING_HARNESS = """
import json, sys
sys.stdin.read()
usage = {"input_tokens": 17679, "cache_creation_input_tokens": 0, "cache_read_input_tokens": 0, "output_tokens": 3}
print(json.dumps({"type": "assistant", "message": {"content": [{"type": "text", "text": "ok"}], "usage": usage}}))
print(json.dumps({"type": "result", "result": "ok", "usage": usage}))
"""

SILENT_HARNESS = """
import json, sys
sys.stdin.read()
usage = {"input_tokens": 17679, "cache_creation_input_tokens": 0, "cache_read_input_tokens": 0, "output_tokens": 3}
print(json.dumps({"type": "result", "result": "ok", "usage": usage}))
"""


def _first_reply_usage(tmp_path: Path, harness: str, session_id: str) -> dict[str, Any]:
    tmp_path.mkdir(parents=True, exist_ok=True)
    script = tmp_path / "harness.py"
    script.write_text(harness, encoding="utf-8")
    driver = CommandLineResponder(
        [sys.executable, str(script)], name="claude", stream_format="claude-stream-json"
    )
    reg = _registry(tmp_path, driver)
    manifest = reg.catalog.create(
        session_id=session_id,
        name=None,
        driver="claude",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed="",
        make_repository=False,
    )

    def build(_m: SessionManifest, _root: Path) -> UserMessage:
        return UserMessage(
            text="hello",
            turn_index=reg.turn_queue.next_turn_index(session_id),
            assembled_prompt="hello",
            slash_source="user",
        )

    reg.dispatcher.turn_sync(session_id, resume_event_builder=build)
    (reply,) = [e for e in read_record(manifest.record_root) if e["kind"] == "ModelReply"]
    return dict(reply["payload"]["usage"])


def test_the_reply_carries_it_only_when_reported(tmp_path: Path) -> None:
    reported = _first_reply_usage(tmp_path / "reported", REPORTING_HARNESS, "s_00000000000000d5")
    silent = _first_reply_usage(tmp_path / "silent", SILENT_HARNESS, "s_00000000000000d6")
    assert "first_call_prompt_tokens" not in silent
    assert reported["first_call_prompt_tokens"] == 17679


def test_a_harness_session_compacts_when_its_first_call_says_so(tmp_path: Path) -> None:
    script = tmp_path / "fake_harness.py"
    script.write_text(FAKE_HARNESS, encoding="utf-8")
    driver = CommandLineResponder(
        [sys.executable, str(script)], name="claude", stream_format="claude-stream-json"
    )
    reg = _registry(tmp_path, driver)
    sid = "s_00000000000000d4"
    manifest = reg.catalog.create(
        session_id=sid,
        name=None,
        driver="claude",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed="",
        make_repository=False,
    )
    for word in ("alpha", "bravo"):
        text = (word + " ") * 170

        def build(_m: SessionManifest, _root: Path, text: str = text) -> UserMessage:
            return UserMessage(
                text=text,
                turn_index=reg.turn_queue.next_turn_index(sid),
                assembled_prompt=text,
                slash_source="user",
            )

        reg.dispatcher.turn_sync(sid, resume_event_builder=build)
    events = list(read_record(manifest.record_root))
    replies = [e["payload"]["usage"] for e in events if e["kind"] == "ModelReply"]
    assert all(isinstance(u.get("first_call_prompt_tokens"), int) for u in replies)
    compacted = [e["payload"] for e in events if e["kind"] == "TranscriptCompacted"]
    assert compacted, "the second turn did not compact"
    assert compacted[-1]["token_scale"] == 1.5
