# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session whose turns a script sends: the driver stepper fires the next message on each
`Returned`, and the last turn, `/exit`, finalises the run."""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable, Mapping
from pathlib import Path
from typing import Any

from substrate_tools.tool import Tool
from substrate import (
    Initial,
    PerEvent,
    Predicate,
    Producer,
    RegistrationError,
    Topology,
    Trigger,
    threshold_count,
)
from substrate_language_models.deterministic_responder import DeterministicResponder
from topologies.session.configuration import SessionConfig
from topologies.session.topology import SessionTopology
from topologies.session.events import Returned
from topologies.session.events import SessionEnded
from topologies.session.events import UserMessage
from topologies.session.session_vocabulary.kinds import SessionProducerKind
from topologies.session.session_vocabulary.kinds import SessionTriggerId

_CI_SESSION_ID = "s_CI"
_CI_SEED = "you are a companion in a terminal session"
_CI_WORKSPACE = "/tmp/session-ci"  # noqa: S108 — a label on the record; the CI tools touch no files
_CI_TURNS_DEFAULT: tuple[str, ...] = (
    "what is (2 + 3) times 4?",
    "and now what is 6 minus 5?",
    "/exit",
)


StepperBody = Callable[[Mapping[str, int]], AsyncIterator[UserMessage]]


def _ci_stepper_factory(turns: tuple[str, ...]) -> StepperBody:
    async def _stepper(given: Mapping[str, int]) -> AsyncIterator[UserMessage]:
        turn_index = given["turn_index"]
        if turn_index < len(turns):
            yield UserMessage(
                text=turns[turn_index],
                turn_index=turn_index,
                assembled_prompt="",
                slash_source="ci",
            )

    _stepper.__qualname__ = "_ci_stepper_factory.<locals>.<lambda>"
    return _stepper


def _refuse_a_script_without_its_end(turns: tuple[str, ...]) -> None:
    if not turns:
        raise RegistrationError(
            "ci_session_topology: turns is empty; the last entry must be '/exit' so the CI "
            "record finalises via end-on-exit → SessionEnded."
        )
    if turns[-1] != "/exit":
        raise RegistrationError(
            f"ci_session_topology: turns[-1] must be '/exit' (got {turns[-1]!r}); "
            "the CI record needs a clean finalisation via end-on-exit → SessionEnded."
        )


def _next_turn(
    stepper: Producer[Mapping[str, int], UserMessage], turn_count: int
) -> Trigger[Returned, Mapping[str, int]]:
    return Trigger(
        on=Returned,
        start=stepper,
        when=Predicate(lambda context: context.event.turn_index + 1 < turn_count),
        input=lambda context: {"turn_index": context.event.turn_index + 1},
        name=SessionTriggerId.DRIVER_STEPPER_ON_RETURNED,
        policy=PerEvent(),
    )


def ci_session_topology(
    *,
    tools: dict[str, Tool],
    turns: tuple[str, ...] = _CI_TURNS_DEFAULT,
    session_id: str = _CI_SESSION_ID,
    per_turn: str = "",
    role: str | None = None,
    role_repo_root: Path | None = None,
    bundle: str | None = None,
    parent_context: dict[str, Any] | None = None,
) -> Topology:
    _refuse_a_script_without_its_end(turns)
    session = SessionTopology(
        SessionConfig(
            driver=DeterministicResponder(seed=0),
            driver_name="deterministic",
            context_window=4096,
            max_output_tokens=2048,
            seed=_CI_SEED,
            tools=tools,
            per_turn=per_turn,
            turn_max_steps=8,
            session_id=session_id,
            workspace_path=_CI_WORKSPACE,
            role=role,
            role_repo_root=role_repo_root,
            bundle=bundle,
            parent_context=parent_context,
            termination=threshold_count(SessionEnded.__name__, 1),
        )
    )
    stepper: Producer[Mapping[str, int], UserMessage] = Producer(
        _ci_stepper_factory(turns),
        (UserMessage,),
        name=SessionProducerKind.DRIVER_STEPPER,
        deterministic=True,
    )
    return Topology(
        producers=(*session.producers, stepper),
        views=session.views,
        triggers=(*session.triggers, _next_turn(stepper, len(turns))),
        routes=session.routes,
        initial=(*session.initial, Initial(stepper, {"turn_index": 0})),
        termination=session.termination,
    )
