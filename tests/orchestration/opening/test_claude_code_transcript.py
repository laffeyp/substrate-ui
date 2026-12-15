# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A Claude Code transcript is read from its last compaction: that compaction's summary, then every
message after it, as the kinds Substrate's history renders. Thinking, attachments and side chains
stay out. The fixture is hand-written in Claude Code's JSONL form, two compactions deep.
"""

from __future__ import annotations

import json
from pathlib import Path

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
