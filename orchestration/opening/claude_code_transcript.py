# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A new session that continues a Claude Code transcript: the transcript read into turns."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from orchestration.vocabulary.events import MODEL_REPLY


def _tool_result_text(content: Any) -> str:
    if isinstance(content, str):
        return content
    parts: list[str] = []
    for block in content or []:
        if isinstance(block, dict) and block.get("type") == "text":
            parts.append(str(block.get("text", "")))
        elif isinstance(block, dict) and block.get("type") == "image":
            parts.append("[image]")
    return "\n".join(parts)


def claude_code_continuation(path: Path) -> dict[str, Any]:
    entries: list[tuple[int, dict[str, Any]]] = []
    with path.open(encoding="utf-8") as fh:
        for lineno, line in enumerate(fh, start=1):
            if not line.strip():
                continue
            try:
                entry = json.loads(line)
            except json.JSONDecodeError:
                continue
            if isinstance(entry, dict):
                entries.append((lineno, entry))
    start = 0
    for i, (_n, entry) in enumerate(entries):
        if entry.get("type") == "system" and entry.get("subtype") == "compact_boundary":
            start = i + 1
    events: list[dict[str, Any]] = []
    turn_index = 0
    summary_line: int | None = None
    messages = 0
    for lineno, entry in entries[start:]:
        kind = entry.get("type")
        if kind not in ("user", "assistant") or entry.get("isSidechain"):
            continue
        messages += 1
        content = (entry.get("message") or {}).get("content")
        blocks = (
            [{"type": "text", "text": content}] if isinstance(content, str) else list(content or [])
        )
        if kind == "user":
            if entry.get("isCompactSummary") and summary_line is None:
                summary_line = lineno
            texts: list[str] = []
            for block in blocks:
                if not isinstance(block, dict):
                    continue
                if block.get("type") == "text":
                    texts.append(str(block.get("text", "")))
                elif block.get("type") == "tool_result":
                    events.append(
                        {
                            "kind": "HarnessToolResult",
                            "payload": {
                                "call_id": str(block.get("tool_use_id", "")),
                                "output": _tool_result_text(block.get("content")),
                                "ok": not block.get("is_error"),
                            },
                        }
                    )
            if texts:
                events.append(
                    {
                        "kind": "UserMessage",
                        "payload": {"text": "\n".join(texts), "turn_index": turn_index},
                    }
                )
                turn_index += 1
        else:
            for block in blocks:
                if not isinstance(block, dict):
                    continue
                if block.get("type") == "text" and block.get("text"):
                    events.append(
                        {
                            "kind": MODEL_REPLY,
                            "payload": {"text": str(block["text"]), "stop_reason": "end_turn"},
                        }
                    )
                elif block.get("type") == "tool_use":
                    events.append(
                        {
                            "kind": "HarnessToolCall",
                            "payload": {
                                "call_id": str(block.get("id", "")),
                                "tool": str(block.get("name", "?")),
                                "args": block.get("input") or {},
                            },
                        }
                    )
    if not turn_index:
        raise ValueError(f"{path} holds no message")
    return {
        "turns": events,
        "provenance": {
            "tool": "claude_code",
            "path": str(path),
            "summary_line": summary_line,
            "messages": messages,
        },
    }
