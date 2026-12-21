# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The frames of a run record: built for a test that has no run, read back, and chosen by kind."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from substrate import Event, read_record
from substrate.record.framing import frame


def build_frame(seq: int, kind: str, payload: dict[str, object]) -> bytes:
    event = Event(seq=seq, kind=kind, schema=f"{kind}@1", producer=None, t=0.0, payload=payload)
    return frame(event)


def frame_fields(seq: int, kind: str, **payload: object) -> dict[str, Any]:
    return {"seq": seq, "kind": kind, "payload": payload}


def read_frames(record_root: Path) -> list[dict[str, Any]]:
    return list(read_record(record_root))


def frames_of_kind(frames: list[dict[str, Any]], kind: str) -> list[dict[str, Any]]:
    return [recorded for recorded in frames if recorded["kind"] == kind]


def streamed_pieces(frames: list[dict[str, Any]]) -> list[tuple[str, int, bool]]:
    payloads = [recorded["payload"] for recorded in frames]
    return [(payload["chunk"], payload["offset"], payload["eof"]) for payload in payloads]
