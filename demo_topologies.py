# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Demo topologies for gen_demo_records.py, which runs them to create the `demo_*` fixture records.
The resumable topology mirrors the runtime's own pause/resume reference: stage1
runs, the run PAUSES awaiting an external ApprovalGranted, and a resume Trigger fires the
continuation (stage2) to a terminal — the same record, the same dense seq sequence."""

from __future__ import annotations

import json
from enum import StrEnum
from typing import Any

from msgspec import Struct
from substrate_boundary import (
    Initial,
    ModelRequest,
    ModelResponse,
    ModelUsage,
    PerEvent,
    Producer,
    Tool,
    Topology,
    Trigger,
    any_of,
    pause_await_input,
    model_step,
    quiescence,
    tool_loop_topology,
)


class Stage1Done(Struct, frozen=True):
    value: int


class Stage2Done(Struct, frozen=True):
    value: int


class ApprovalGranted(Struct, frozen=True):
    """The external resume event a resume Trigger subscribes to (externally supplied,
    producer=null)."""

    approved: bool


async def _stage1(_inp: Any) -> Any:
    yield Stage1Done(value=1)


async def _stage2(inp: Any) -> Any:
    yield Stage2Done(value=inp["value"] + 1)


def _paused_when(ctx: Any) -> bool:
    # pause once stage1 is done AND no approval has arrived yet; after the resume event is on the
    # log this is False, so the continuation runs to quiescence instead of re-pausing.
    return ctx.counts("Stage1Done") >= 1 and ctx.counts("ApprovalGranted") == 0


class _DemoVocab(StrEnum):
    """The resume Trigger's id, pinned to the name the records carry."""

    T_ON_APPROVAL = "on-approval"


def resumable_topology() -> Topology:
    stage1: Producer[Any, Any] = Producer(_stage1, (Stage1Done,))
    stage2: Producer[Any, Any] = Producer(_stage2, (Stage2Done,))
    on_approval: Trigger[ApprovalGranted, Any] = Trigger(
        on=ApprovalGranted,
        start=stage2,
        when=lambda c: bool(c.event.approved),
        input=lambda c: {"value": 1},
        name=_DemoVocab.T_ON_APPROVAL,
        policy=PerEvent(),
    )
    return Topology(
        producers=(stage1, stage2),
        triggers=(on_approval,),
        initial=(Initial(stage1, None),),
        termination=any_of(
            pause_await_input(_paused_when, resume_condition="ApprovalGranted"),
            quiescence(),
        ),
        # ApprovalGranted arrives from outside (the resume event), so no Producer emits it.
        external=(ApprovalGranted,),
    )


def approval_event() -> ApprovalGranted:
    """The external event that resumes a paused resumable_topology run."""
    return ApprovalGranted(approved=True)


class ScriptedCalls:
    """A text responder that answers each model call with the next scripted tool call as a JSON
    object, then with `done` once the script is spent."""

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
) -> Topology:
    """The tool loop making the scripted calls of `tools`, in order."""
    return tool_loop_topology(
        model_step=model_step(ScriptedCalls(calls), tools, "make the scripted calls"),
        tools=tools,
        deterministic=False,
        max_steps=4,
    )
