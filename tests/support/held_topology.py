# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A topology that gives one event at once and holds its second until the test opens a gate."""

from __future__ import annotations

import asyncio
import threading
from collections.abc import AsyncIterator

from msgspec import Struct
from substrate import Initial, PerEvent, Producer, Topology, Trigger, quiescence

HOLD_SECONDS = 30


class HeldFirst(Struct, frozen=True):
    value: int


class HeldSecond(Struct, frozen=True):
    value: int


async def _first(_input: None) -> AsyncIterator[HeldFirst]:
    yield HeldFirst(value=1)


def held_topology(gate: threading.Event) -> Topology:
    async def _second(_input: None) -> AsyncIterator[HeldSecond]:
        await asyncio.to_thread(gate.wait, HOLD_SECONDS)
        yield HeldSecond(value=2)

    first = Producer(_first, (HeldFirst,))
    second = Producer(_second, (HeldSecond,))
    return Topology(
        producers=(first, second),
        triggers=(
            Trigger(
                on=HeldFirst,
                start=second,
                input=lambda context: None,
                policy=PerEvent(),
            ),
        ),
        initial=(Initial(first, None),),
        termination=quiescence(),
    )
