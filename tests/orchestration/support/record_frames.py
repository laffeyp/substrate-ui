# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Builds one frame of a run record, for a test that writes a record without a run."""

from __future__ import annotations

from substrate import Event
from substrate.record.framing import frame


def build_frame(seq: int, kind: str, payload: dict[str, object]) -> bytes:
    event = Event(seq=seq, kind=kind, schema=f"{kind}@1", producer=None, t=0.0, payload=payload)
    return frame(event)
