# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The events that move a turn from one state to the next, built for a test that has no run."""

from __future__ import annotations

from substrate import Event


def turn_event(kind: str, **payload: object) -> Event:
    return Event(seq=0, kind=kind, schema="", producer=None, t=0.0, payload=payload)


def lifecycle_event(kind: str, producer_kind: str) -> Event:
    producer = {"kind": producer_kind, "instance": "i", "parent": None}
    return turn_event(kind, producer=producer)
