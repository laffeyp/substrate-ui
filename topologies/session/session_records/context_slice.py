# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A text slice of a record, and the parse of the request that names it."""

from __future__ import annotations

import json
from collections.abc import Mapping
from pathlib import Path
from typing import Any, NamedTuple

from substrate import read_record
from topologies.session.events import FinalAnswer
from topologies.session.session_records.session_record import is_final_reply


OPEN_END_SEQUENCE = 2**31


def parse_slice_request(request: Mapping[str, Any]) -> tuple[tuple[int, int], tuple[str, ...]]:
    range_raw = request.get("parent_seq_range")
    if isinstance(range_raw, (list, tuple)) and len(range_raw) == 2:
        sequence_range = (int(range_raw[0]), int(range_raw[1]))
    else:
        sequence_range = (0, OPEN_END_SEQUENCE)
    kinds_raw = request.get("kinds") or ()
    return sequence_range, tuple(str(kind) for kind in kinds_raw)


def slice_kind_matches(env: Mapping[str, Any], kinds: set[str]) -> bool:
    kind = env.get("kind")
    if kind in kinds:
        return True
    payload = env.get("payload") or {}
    if not isinstance(payload, Mapping):
        return False
    return FinalAnswer.__name__ in kinds and is_final_reply(kind, payload)


class ContextSlice(NamedTuple):
    text: str = ""
    elided_count: int = 0
    elided_bytes: int = 0
    is_one_event_cut: bool = False


def _size(block: str) -> int:
    return len(block.encode("utf-8"))


def _slice_of_one_large_event(block: str, others: list[str], cap_bytes: int) -> ContextSlice:
    others_bytes = sum(_size(other) for other in others)
    left_out = (
        f"{len(others)} more matching events elided ({others_bytes} bytes)"
        if others
        else "no other events fit"
    )
    note = (
        f"\n... this single event is {_size(block)} bytes, larger than the "
        f"{cap_bytes}-byte slice cap; {left_out}"
    )
    return ContextSlice(block + note, len(others), others_bytes, is_one_event_cut=True)


def _slice_within(blocks: list[str], cap_bytes: int) -> ContextSlice:
    kept: list[str] = []
    elided: list[int] = []
    room = cap_bytes
    for block in blocks:
        if _size(block) <= room:
            kept.append(block)
            room -= _size(block)
        else:
            elided.append(_size(block))
    text = "\n".join(kept)
    if elided:
        text += f"\n... {len(elided)} events elided; narrow the range ({sum(elided)} bytes)"
    return ContextSlice(text, len(elided), sum(elided))


def extract_context_slice(
    record_root: Path,
    parent_seq_range: tuple[int, int],
    kinds: tuple[str, ...],
    cap_bytes: int,
) -> ContextSlice:
    first, last = parent_seq_range
    blocks = [
        format_context_event(event)
        for event in read_record(record_root, resolve_blobs=True)
        if first <= int(event.get("seq", -1)) <= last
        and (not kinds or slice_kind_matches(event, set(kinds)))
    ]
    if not blocks:
        return ContextSlice()
    if _size(blocks[0]) > cap_bytes:
        return _slice_of_one_large_event(blocks[0], blocks[1:], cap_bytes)
    return _slice_within(blocks, cap_bytes)


def format_context_event(env: dict[str, Any]) -> str:
    seq = env.get("seq", "?")
    kind = env.get("kind", "?")
    payload = env.get("payload") or {}
    if isinstance(payload, dict):
        payload_repr = json.dumps(payload, sort_keys=True)
    else:
        payload_repr = repr(payload)
    return f"[seq={seq} kind={kind}] {payload_repr}"


__all__ = [
    "ContextSlice",
    "extract_context_slice",
    "format_context_event",
    "parse_slice_request",
    "slice_kind_matches",
]
