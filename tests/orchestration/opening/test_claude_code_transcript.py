# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A Claude Code transcript is read from its last compaction: that compaction's summary, then every
message after it, as the kinds Substrate's history renders. Thinking, attachments and side chains
stay out. The fixture is hand-written in Claude Code's JSONL form, two compactions deep.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from topologies.session.session_management.session_creation import claude_code_transcript

FIXTURE = Path(__file__).resolve().parents[2] / "fixtures" / "claude_code_session_494.jsonl"


def test_the_reader_takes_the_last_summary_and_what_follows() -> None:
    got = claude_code_transcript.claude_code_continuation(FIXTURE)
    kinds = [
        (
            e["kind"],
            e["payload"].get("text") or e["payload"].get("tool") or e["payload"].get("output"),
        )
        for e in got["turns"]
    ]
    assert kinds == [
        ("UserMessage", "SECOND SUMMARY: the editor roadmap closed; the second build is next."),
        ("UserMessage", "List the folder."),
        ("ModelReply", "Listing it."),
        ("HarnessToolCall", "Bash"),
        ("HarnessToolResult", "a.txt\nb.txt"),
        ("HarnessToolCall", "Read"),
        ("HarnessToolResult", "File does not exist."),
        ("ModelReply", "Two files: a.txt and b.txt."),
        ("UserMessage", "Now continue in Substrate."),
    ]
    failed = [
        e for e in got["turns"] if e["kind"] == "HarnessToolResult" and not e["payload"]["ok"]
    ]
    assert len(failed) == 1
    assert got["provenance"] == {
        "tool": "claude_code",
        "path": str(FIXTURE),
        "summary_line": 7,
        "messages": 8,
    }
    text = json.dumps(got)
    for absent in (
        "FIRST SUMMARY",
        "between the compactions",
        "PRIVATE THINKING",
        "ATTACHED CLAUDE.md",
        "SIDECHAIN",
    ):
        assert absent not in text


def _transcript(tmp_path: Path, *lines: object) -> Path:
    path = tmp_path / "transcript.jsonl"
    written = [line if isinstance(line, str) else json.dumps(line) for line in lines]
    path.write_text("\n".join(written), encoding="utf-8")
    return path


def test_a_broken_line_is_passed_over_and_a_result_stands_before_the_text(tmp_path: Path) -> None:
    image_and_text = [{"type": "image"}, {"type": "text", "text": "one pixel"}]
    content = [
        {"type": "text", "text": "Look."},
        {"type": "tool_result", "tool_use_id": "t1", "content": image_and_text},
        "no block",
    ]
    path = _transcript(
        tmp_path, "{broken", "[1]", "", {"type": "user", "message": {"content": content}}
    )

    turns = claude_code_transcript.claude_code_continuation(path)["turns"]

    assert turns == [
        {
            "kind": "HarnessToolResult",
            "payload": {"call_id": "t1", "output": "[image]\none pixel", "ok": True},
        },
        {"kind": "UserMessage", "payload": {"text": "Look.", "turn_index": 0}},
    ]


def test_a_transcript_with_no_message_is_refused(tmp_path: Path) -> None:
    path = _transcript(tmp_path, {"type": "assistant", "message": {"content": "Alone."}})

    with pytest.raises(ValueError, match="holds no message"):
        claude_code_transcript.claude_code_continuation(path)
