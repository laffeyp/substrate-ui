# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""An interrupt sent into a live run gives the next prompt one fragment; no interrupt gives none.

The interrupt comes from the session's input Producer, as the app sends it, into a topology that
holds that Producer, the fragment's Producer and one that keeps the run alive.
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from typing import Any

from msgspec import Struct

from substrate import (
    Initial,
    PerEvent,
    Producer,
    Runtime,
    Topology,
    Trigger,
    quiescence,
    read_record,
)
from topologies.session.events import InterruptRequested
from topologies.session.events import PromptFragment
from topologies.session.prompt_assembly.interrupt_fragment import (
    interrupt_fragment_producer_factory,
)
from topologies.session.session_inputs.input_producer import SESSION_INPUT


class Beat(Struct, frozen=True):
    n: int


async def _pulse(_inp: object) -> AsyncIterator[Beat]:
    for i in range(1, 5):
        await asyncio.sleep(0.05)
        yield Beat(n=i)


def _minimal_interrupt_topology() -> Topology:

    pulse = Producer(_pulse, (Beat,))
    interrupt_fragment: Producer[Any, Any] = Producer(
        interrupt_fragment_producer_factory()(), (PromptFragment,), deterministic=True
    )
    return Topology(
        producers=(pulse, interrupt_fragment, SESSION_INPUT),
        initial=(Initial(pulse, input=None),),
        triggers=(
            Trigger(
                on=InterruptRequested,
                start=interrupt_fragment,
                input=lambda c: {"tier": c.event.tier, "source": c.event.source},
                policy=PerEvent(),
            ),
        ),
        termination=quiescence(),
    )


def test_injected_interrupt_produces_a_fragment_with_the_directive(tmp_path):

    async def _run() -> None:
        runtime = Runtime(tmp_path / "rec")

        async def _fire() -> None:
            await asyncio.sleep(0.1)
            request = InterruptRequested(session_id="s_test", tier="soft", source="test:injection")
            runtime.start_producer(Initial(SESSION_INPUT, request))

        await asyncio.gather(runtime.run(_minimal_interrupt_topology()), _fire())

    asyncio.run(_run())
    envs = list(read_record(tmp_path / "rec"))

    marks = [e for e in envs if e.get("kind") == "InterruptRequested"]
    assert len(marks) == 1, f"expected 1 InterruptRequested envelope, got {len(marks)}"
    assert marks[0]["producer"]["kind"] == SESSION_INPUT.kind
    assert marks[0]["payload"] == {
        "session_id": "s_test",
        "tier": "soft",
        "source": "test:injection",
    }

    fragments = [
        e
        for e in envs
        if e.get("kind") == "PromptFragment" and e["payload"].get("source") == "interrupt"
    ]
    assert len(fragments) == 1, f"expected 1 interrupt fragment, got {len(fragments)}"
    payload = fragments[0]["payload"]
    assert payload["precedence"] == 95
    assert payload["provenance"]["tier"] == "soft"
    assert payload["provenance"]["source"] == "test:injection"
    assert "user requested an interrupt" in payload["text"].lower()


def test_no_injection_yields_no_interrupt_fragment(tmp_path):

    async def _run() -> None:
        runtime = Runtime(tmp_path / "rec")
        await runtime.run(_minimal_interrupt_topology())

    asyncio.run(_run())
    envs = list(read_record(tmp_path / "rec"))
    interrupt_fragments = [
        e
        for e in envs
        if e.get("kind") == "PromptFragment" and e["payload"].get("source") == "interrupt"
    ]
    assert len(interrupt_fragments) == 0
