# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Write the committed record of a parked session: one turn replied, waiting for the next message.

The committed CI records all end with `SessionEnded`. This one does not: it drives one scripted turn
through a session and leaves the session's own policy in place, so the run pauses once the turn has
returned, and the record's events file keeps its `.open` suffix. It proves that a session parked by
earlier code resumes under later code.

So no test writes it, and it is not written again when the code changes. Run the script by hand, and
only to make the fixture anew under today's code:

    uv run --project . python scripts/generate/gen_parked_session_record.py
"""

from __future__ import annotations

import asyncio
import shutil
import sys
from collections.abc import AsyncIterator
from pathlib import Path

from substrate import Ctx, Initial, PerEvent, Predicate, Producer, Topology, Trigger, read_record
from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate_tools.calculator import CALCULATOR

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from topologies.session.configuration import SessionConfig
from topologies.session.events import Returned, SessionEnded, UserMessage
from topologies.session.session_vocabulary.kinds import SessionProducerKind, SessionTriggerId
from topologies.session.topology import SessionTopology

FIXTURES = Path(__file__).resolve().parents[2] / "tests" / "fixtures"
PARKED_RECORD = FIXTURES / "parked_session.record"
TURNS = ("what is (2 + 3) times 4?",)

type Step = dict[str, int]


async def scripted_message(step: Step) -> AsyncIterator[UserMessage]:
    turn_index = step["turn_index"]
    if turn_index < len(TURNS):
        yield UserMessage(
            text=TURNS[turn_index],
            turn_index=turn_index,
            assembled_prompt="",
            slash_source="ci",
        )


scripted_message.__qualname__ = "_stepper_factory.<locals>.<lambda>"


has_more_turns: Predicate[Ctx[Returned]] = Predicate(
    lambda context: context.event.turn_index + 1 < len(TURNS)
)


def next_step(context: Ctx[Returned]) -> Step:
    return {"turn_index": context.event.turn_index + 1}


def parked_session_topology() -> Topology:
    session = SessionTopology(
        config=SessionConfig(
            driver=DeterministicResponder(seed=0),
            driver_name="deterministic",
            context_window=4096,
            max_output_tokens=2048,
            seed="you are a companion in a terminal session",
            tools=CALCULATOR,
            per_turn="",
            max_turns=200,
            turn_max_steps=8,
            session_id="s_PARKED",
            workspace_path="/tmp/session-parked",  # noqa: S108 — a label on the record, touches no files
            script=None,
        )
    )
    driver_stepper: Producer[Step, UserMessage] = Producer(
        scripted_message,
        (UserMessage,),
        name=SessionProducerKind.DRIVER_STEPPER,
        deterministic=True,
    )
    next_message: Trigger[Returned, Step] = Trigger(
        on=Returned,
        start=driver_stepper,
        when=has_more_turns,
        input=next_step,
        name=SessionTriggerId.DRIVER_STEPPER_ON_RETURNED,
        policy=PerEvent(),
    )
    return Topology(
        producers=(*session.producers, driver_stepper),
        views=session.views,
        triggers=(*session.triggers, next_message),
        routes=session.routes,
        initial=(*session.initial, Initial(driver_stepper, {"turn_index": 0})),
        termination=session.termination,
    )


async def write_parked_record() -> None:
    if PARKED_RECORD.exists():
        shutil.rmtree(PARKED_RECORD)
    result = await parked_session_topology().run(PARKED_RECORD)
    kinds = [event["kind"] for event in read_record(PARKED_RECORD)]
    of_the_session = [kind for kind in kinds if not kind.startswith("substrate.")]
    print(f"wrote {PARKED_RECORD} ({len(kinds)} frames)")
    print(f"run status: {result.status}")
    print(f"domain frames: {of_the_session}")
    if SessionEnded.__name__ in of_the_session:
        raise SystemExit("record is not parked: it holds a SessionEnded frame")


if __name__ == "__main__":
    asyncio.run(write_parked_record())
