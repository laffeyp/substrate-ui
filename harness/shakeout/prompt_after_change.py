# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Print, for each SessionChanged in a session record, whether the next prompt carries its text.

One JSON line goes to standard output: [{"field", "old", "new", "message", "written",
"new_text_in_prompt", "old_text_in_prompt"}]. `message` is the last user message before the change.
`written` counts the non-empty fragments the change wrote: those whose generation lies from that
message's seq up to the next message's. `new_text_in_prompt` says that each of them stands in the
first PromptComposed after the change. `old_text_in_prompt` says that a non-empty fragment of the
same source, written before the change, still stands in it.

    python harness/shakeout/prompt_after_change.py <record folder>
"""

from __future__ import annotations

import json
import sys
from collections.abc import Iterable
from typing import Any

from substrate import read_record

type Envelope = dict[str, Any]


def of_kind(events: Iterable[Envelope], kind: str) -> list[Envelope]:
    return [event for event in events if event["kind"] == kind]


def composed_text(prompt: Envelope) -> str:
    payload = prompt.get("payload") or {}
    return f"{payload.get('system') or ''}\n{payload.get('text') or ''}"


def written_between(fragments: list[Envelope], first: int, end: float) -> list[Envelope]:
    written = []
    for fragment in fragments:
        generation = (fragment["payload"].get("provenance") or {}).get("generation")
        if isinstance(generation, int) and first <= generation < end:
            written.append(fragment["payload"])
    return written


def replaced_texts(earlier: list[Envelope], written: list[Envelope]) -> list[str]:
    sources = {fragment["source"] for fragment in written}
    kept = {fragment["text"] for fragment in written} | {""}
    payloads = [fragment["payload"] for fragment in earlier]
    return [
        payload["text"]
        for payload in payloads
        if payload["source"] in sources and payload["text"] not in kept
    ]


def delivery(events: list[Envelope], position: int) -> Envelope:
    earlier, later = events[:position], events[position:]
    message = of_kind(earlier, "UserMessage")[-1]
    end = next((event["seq"] for event in of_kind(later, "UserMessage")), float("inf"))
    written = written_between(of_kind(events, "PromptFragment"), message["seq"], end)
    prompt = next(iter(of_kind(later, "PromptComposed")), None)
    text = composed_text(prompt or {})
    texts = [fragment["text"] for fragment in written if fragment["text"]]
    change = events[position]["payload"]
    return {
        "field": change["field"],
        "old": change["old"],
        "new": change["new"],
        "message": message["payload"].get("text", ""),
        "written": len(texts),
        "new_text_in_prompt": prompt is not None and all(new in text for new in texts),
        "old_text_in_prompt": any(
            old in text for old in replaced_texts(of_kind(earlier, "PromptFragment"), written)
        ),
    }


def deliveries(events: list[Envelope]) -> list[Envelope]:
    return [
        delivery(events, position)
        for position, event in enumerate(events)
        if event["kind"] == "SessionChanged"
    ]


if __name__ == "__main__":
    print(json.dumps(deliveries(list(read_record(sys.argv[1], resolve_blobs=True)))))
