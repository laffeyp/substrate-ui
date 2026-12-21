# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A Claude Code transcript read into the turns a new session continues."""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any

from topologies.session.events import HarnessToolCall
from topologies.session.events import HarnessToolResult
from topologies.session.events import ModelReply
from topologies.session.events import UserMessage

type NumberedEntry = tuple[int, dict[str, Any]]


def _entries(path: Path) -> Iterator[NumberedEntry]:
    with path.open(encoding="utf-8") as file:
        for number, line in enumerate(file, start=1):
            try:
                entry = json.loads(line)
            except json.JSONDecodeError:
                continue
            if isinstance(entry, dict):
                yield number, entry


def _messages_since_compaction(path: Path) -> list[NumberedEntry]:
    messages: list[NumberedEntry] = []
    for number, entry in _entries(path):
        if entry.get("type") == "system" and entry.get("subtype") == "compact_boundary":
            messages = []
        elif entry.get("type") in ("user", "assistant") and not entry.get("isSidechain"):
            messages.append((number, entry))
    return messages


def _blocks(entry: dict[str, Any]) -> list[dict[str, Any]]:
    content = (entry.get("message") or {}).get("content")
    if isinstance(content, str):
        return [{"type": "text", "text": content}]
    return [block for block in content or [] if isinstance(block, dict)]


def _result_text(content: object) -> str:
    if isinstance(content, str):
        return content
    parts: list[str] = []
    for block in content if isinstance(content, list) else []:
        if isinstance(block, dict) and block.get("type") == "text":
            parts.append(str(block.get("text", "")))
        elif isinstance(block, dict) and block.get("type") == "image":
            parts.append("[image]")
    return "\n".join(parts)


def _event(event_type: type, **payload: object) -> dict[str, Any]:
    return {"kind": event_type.__name__, "payload": payload}


def _tool_results(blocks: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [
        _event(
            HarnessToolResult,
            call_id=str(block.get("tool_use_id", "")),
            output=_result_text(block.get("content")),
            ok=not block.get("is_error"),
        )
        for block in blocks
        if block.get("type") == "tool_result"
    ]


def _model_events(blocks: list[dict[str, Any]]) -> Iterator[dict[str, Any]]:
    for block in blocks:
        if block.get("type") == "text" and block.get("text"):
            yield _event(ModelReply, text=str(block["text"]), stop_reason="end_turn")
        elif block.get("type") == "tool_use":
            yield _event(
                HarnessToolCall,
                call_id=str(block.get("id", "")),
                tool=str(block.get("name", "?")),
                args=block.get("input") or {},
            )


def claude_code_continuation(path: Path) -> dict[str, Any]:
    messages = _messages_since_compaction(path)
    events: list[dict[str, Any]] = []
    turn_index = 0
    for _, entry in messages:
        blocks = _blocks(entry)
        if entry["type"] == "assistant":
            events.extend(_model_events(blocks))
            continue
        events.extend(_tool_results(blocks))
        texts = [str(block.get("text", "")) for block in blocks if block.get("type") == "text"]
        if texts:
            events.append(_event(UserMessage, text="\n".join(texts), turn_index=turn_index))
            turn_index += 1
    if not turn_index:
        raise ValueError(f"{path} holds no message")
    summaries = (
        number
        for number, entry in messages
        if entry["type"] == "user" and entry.get("isCompactSummary")
    )
    return {
        "turns": events,
        "provenance": {
            "tool": "claude_code",
            "path": str(path),
            "summary_line": next(summaries, None),
            "messages": len(messages),
        },
    }
