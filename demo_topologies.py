# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Demo topologies for gen_demo_records.py, which runs them to create the `demo_*` fixture records.
The resumable topology mirrors the runtime's own pause/resume reference: stage1
runs, the run PAUSES awaiting an external ApprovalGranted, and a resume Trigger fires the
continuation (stage2) to a terminal — the same record, the same dense seq sequence."""

from __future__ import annotations

from collections.abc import AsyncIterator
from enum import StrEnum
from typing import Any

from msgspec import Struct
from substrate_boundary import (
    FinalAnswer,
    Initial,
    PerEvent,
    Producer,
    Tool,
    ToolCall,
    Topology,
    Trigger,
    any_of,
    pause_await_input,
    quiescence,
    tool_loop_topology,
)


class Stage1Done(Struct, frozen=True):
    value: int


class Stage2Done(Struct, frozen=True):
    value: int


class ApprovalGranted(Struct, frozen=True):
    """The external resume event a resume Trigger subscribes to (externally supplied, producer=null)."""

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


_NUMBER_PAIR = {
    "type": "object",
    "properties": {"a": {"type": "number"}, "b": {"type": "number"}},
    "required": ["a", "b"],
}

CALCULATOR_TOOLS: dict[str, Tool] = {
    "add": Tool(
        "add",
        "add(a, b) -> a+b",
        True,
        lambda arguments, _context=None: int(arguments[0]) + int(arguments[1]),
        _NUMBER_PAIR,
    ),
    "mul": Tool(
        "mul",
        "mul(a, b) -> a*b",
        True,
        lambda arguments, _context=None: int(arguments[0]) * int(arguments[1]),
        _NUMBER_PAIR,
    ),
}


def scripted_model_step(script: list[tuple[str, list[Any]]]) -> Any:
    """A tool-loop model step that makes the scripted (tool, arguments) calls in order, answers
    with the last tool output, and stops at the first failed call."""

    async def model(inp: Any) -> AsyncIterator[ToolCall | FinalAnswer]:
        step = int(inp.get("step", 0))
        results = list(inp.get("results", []))
        if results and not results[-1].get("ok", True):
            error = results[-1].get("error", "tool failed")
            yield FinalAnswer(text=f"stopped after 1 failed tool call(s): {error}", steps=step)
        elif step < len(script) and not inp.get("final", False):
            tool, call_arguments = script[step]
            yield ToolCall(call_id=f"c{step}", tool=tool, args=list(call_arguments), step=step)
        else:
            answer = str(results[-1].get("output", "")) if results else "no result"
            yield FinalAnswer(text=answer, steps=step)

    return model


def calculator_topology() -> Topology:
    """The tool loop over add and mul: (2 + 3) * 4."""
    return tool_loop_topology(
        model_step=scripted_model_step([("add", [2, 3]), ("mul", [5, 4])]),
        tools=CALCULATOR_TOOLS,
        max_steps=4,
    )
