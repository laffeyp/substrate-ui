# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Two topologies of the demo records: one waits for an approval, one makes scripted tool calls."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator, Mapping
from enum import StrEnum
from typing import Any

from example_topologies.tool_loop import ToolLoop
from example_topologies.tool_loop.model_step import model_step
from msgspec import Struct
from substrate import (
    Initial,
    PerEvent,
    Predicate,
    Producer,
    Topology,
    Trigger,
    any_of,
    input_producer,
    pause_await_input,
    quiescence,
)
from substrate_language_models.model_call import ModelRequest, ModelResponse, ModelUsage
from substrate_tools.tool import Tool


class Stage1Done(Struct, frozen=True):
    value: int


class Stage2Done(Struct, frozen=True):
    value: int


class ApprovalGranted(Struct, frozen=True):
    approved: bool


class DemoTriggerId(StrEnum):
    ON_APPROVAL = "on-approval"


async def _stage1(_input: None) -> AsyncIterator[Stage1Done]:
    yield Stage1Done(value=1)


async def _stage2(given: Mapping[str, int]) -> AsyncIterator[Stage2Done]:
    yield Stage2Done(value=given["value"] + 1)


APPROVAL = input_producer(ApprovalGranted)

is_approved: Predicate[Any] = Predicate(lambda context: context.event.approved)

waits_for_approval: Predicate[Any] = Predicate(
    lambda context: context.counts("Stage1Done") >= 1 and context.counts("ApprovalGranted") == 0
)


def resumable_topology() -> Topology:
    stage1, stage2 = Producer(_stage1, (Stage1Done,)), Producer(_stage2, (Stage2Done,))
    on_approval: Trigger[ApprovalGranted, Any] = Trigger(
        on=ApprovalGranted,
        start=stage2,
        when=is_approved,
        input=lambda _context: {"value": 1},
        name=DemoTriggerId.ON_APPROVAL,
        policy=PerEvent(),
    )
    return Topology(
        producers=(stage1, stage2, APPROVAL),
        triggers=(on_approval,),
        initial=(Initial(stage1, None),),
        termination=any_of(
            pause_await_input(waits_for_approval, resume_condition="ApprovalGranted"),
            quiescence(),
        ),
    )


def approval_event() -> ApprovalGranted:
    return ApprovalGranted(approved=True)


class ScriptedCalls:
    def __init__(self, calls: list[tuple[str, dict[str, Any]]]) -> None:
        self._replies = [json.dumps({"name": tool, "arguments": named}) for tool, named in calls]
        self._served = 0

    async def respond(self, request: ModelRequest) -> ModelResponse:
        text = self._replies[self._served] if self._served < len(self._replies) else "done"
        self._served += 1
        usage = ModelUsage(
            model="ScriptedCalls", prompt_tokens=0, completion_tokens=0, wall_ms=0, estimated=True
        )
        return ModelResponse(text=text, usage=usage)


def scripted_calls_topology(
    calls: list[tuple[str, dict[str, Any]]], tools: dict[str, Tool]
) -> ToolLoop:
    return ToolLoop(
        model_step=model_step(ScriptedCalls(calls), tools, "make the scripted calls"),
        tools=tools,
        deterministic=False,
        max_steps=4,
    )
