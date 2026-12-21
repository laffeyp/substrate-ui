#!/usr/bin/env python3
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Write the `demo_*` run records: real runs whose ends a clean record never shows.

  demo_failed     a View raises, and the run fails
  demo_paused     the run waits for an event from outside
  demo_broken     a Producer fails inside a run that finalises, so its verdict reads NOT CLEAN
  demo_diff_a, b  two runs that part at their third number
  demo_solo_chat  one Producer, one answer
  demo_resumable  a run that an approval would resume
  demo_torn       demo_solo_chat without its end
  demo_delegate   a tool loop that hands work to two child runs, which have records of their own

They go to the folder named on the command line. No folder is the default, because a record of the
same name there is deleted first, and the user's own runs folder is the server's live store. The
tests write them into a state root of their own (tests/conftest.py). To look at them in the app,
point it at a scratch home:

    SUBSTRATE_HOME=/tmp/demo-home uv run python scripts/generate/gen_demo_records.py
    /tmp/demo-home/runs
"""

from __future__ import annotations

import asyncio
import shutil
import sys
from collections.abc import AsyncIterator, Mapping, Sequence
from pathlib import Path
from typing import Any

from msgspec import Struct
from substrate import (
    Event,
    Initial,
    Predicate,
    Producer,
    RunResult,
    Topology,
    View,
    ViewName,
    pause_await_input,
    quiescence,
    threshold_count,
)
from substrate_tools.background_tasks import TaskTable
from substrate_tools.suite import file_and_shell_suite
from substrate_tools.tool import Tool, ToolContext

from demo_topologies import resumable_topology, scripted_calls_topology

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from topologies.session.session_vocabulary.kinds import SUBSTRATE_LAUNCH_VARS


class Ping(Struct, frozen=True):
    n: int


class Num(Struct, frozen=True):
    n: int


class Message(Struct, frozen=True):
    text: str


async def pinger(_input: None) -> AsyncIterator[Ping]:
    yield Ping(n=1)


async def boomer(_input: None) -> AsyncIterator[Ping]:
    raise RuntimeError("ResponderUnavailable: connection refused")
    yield Ping(n=1)


async def assistant(given: Mapping[str, str]) -> AsyncIterator[Message]:
    prompt = given["prompt"][:40]
    yield Message(text=f"Three bullets on: {prompt} — (1) cause (2) impact (3) fix.")


def _explode(_state: None, _event: Event) -> None:
    raise RuntimeError("view aggregation failed")


def failing_view_topology() -> Topology:
    ping = Producer(pinger, (Ping,))
    boom = View(ViewName("boom"), lambda: None, lambda state: state, on=Ping, fold=_explode)
    return Topology(
        producers=(ping,),
        views=(boom,),
        initial=(Initial(ping, None),),
        termination=quiescence(),
    )


def paused_topology() -> Topology:
    ping = Producer(pinger, (Ping,))
    always: Predicate[Any] = Predicate(lambda _context: True)
    return Topology(
        producers=(ping,),
        initial=(Initial(ping, None),),
        termination=pause_await_input(when=always, resume_condition="HumanApproval"),
    )


def failing_producer_topology() -> Topology:
    boom = Producer(boomer, (Ping,))
    return Topology(producers=(boom,), initial=(Initial(boom, None),), termination=quiescence())


def numbers_topology(numbers: Sequence[int]) -> Topology:

    async def emitter(_input: None) -> AsyncIterator[Num]:
        for number in numbers:
            yield Num(n=number)

    emit = Producer(emitter, (Num,))
    return Topology(
        producers=(emit,),
        initial=(Initial(emit, None),),
        termination=threshold_count("Num", len(numbers)),
    )


def solo_chat_topology() -> Topology:
    answer = Producer(assistant, (Message,))
    return Topology(
        producers=(answer,),
        initial=(Initial(answer, {"prompt": "Summarize the Q3 incident report"}),),
        baseline={"dataset": "q3_incidents", "seed": 42},
        termination=threshold_count("Message", 1),
    )


def _clear(record: Path) -> None:
    if record.exists():
        shutil.rmtree(record)
    record.parent.mkdir(parents=True, exist_ok=True)


async def write_record(topology: Topology, record: Path, *, persistent: bool = False) -> RunResult:
    _clear(record)
    result = await topology.run(record, persistent=persistent)
    for lock in record.rglob(".lock"):
        lock.unlink()
    return result


async def write_single_runs(runs: Path) -> None:
    single_runs = [
        ("demo_failed", failing_view_topology(), False),
        ("demo_paused", paused_topology(), True),
        ("demo_broken", failing_producer_topology(), False),
        ("demo_diff_a", numbers_topology([1, 2, 3]), False),
        ("demo_diff_b", numbers_topology([1, 2, 9]), False),
        ("demo_solo_chat", solo_chat_topology(), False),
        ("demo_resumable", resumable_topology(), True),
    ]
    for name, topology, persistent in single_runs:
        result = await write_record(topology, runs / f"{name}.record", persistent=persistent)
        print(f"  {name:14} -> status={result.status}")


def write_torn_copy(whole: Path, torn: Path) -> None:
    _clear(torn)
    shutil.copytree(whole, torn)
    segment = next(torn.glob("events-*.jsonl"))
    frames = [line for line in segment.read_text().splitlines() if line.strip()]
    while frames and "RunFinalised" in frames[-1]:
        frames.pop()
    segment.write_text("\n".join(frames) + "\n")
    print(f"  demo_torn      -> truncated to {len(frames)} frames (no terminal)")


async def write_children(runs: Path) -> list[Path]:
    suite = file_and_shell_suite(
        runs,
        owner="demo",
        tasks=TaskTable(runs / "bash"),
        environment_exclusions=SUBSTRATE_LAUNCH_VARS,
    )
    listing = {"list_dir": suite["list_dir"]}
    children = [runs / "demo_delegate_child.record", runs / "demo_delegate_child2.record"]
    for child in children:
        await write_record(scripted_calls_topology([("list_dir", {"path": "."})], listing), child)
    return children


def delegate_tool(children: Sequence[Path]) -> Tool:
    waiting = list(children)

    def delegate(_arguments: object, _context: ToolContext | None) -> dict[str, Any]:
        child = waiting.pop(0) if len(waiting) > 1 else waiting[0]
        return {"answer": "20", "child_root": str(child.resolve()), "steps": 2}

    return Tool(
        "delegate",
        "delegate(task) -> {answer, child_root, steps}: hand a subtask to a child agent (SIDE EFFECT)",
        False,
        delegate,
        {"type": "object", "properties": {"task": {"type": "string"}}, "required": ["task"]},
    )


async def write_delegation(runs: Path) -> None:
    children = await write_children(runs)
    topology = scripted_calls_topology(
        [("delegate", {"task": "compute (2+3)*4"}), ("delegate", {"task": "compute (4+1)*4"})],
        {"delegate": delegate_tool(children)},
    )
    await write_record(topology, runs / "demo_delegate.record")
    print(
        "  demo_delegate  -> parent splits across TWO children (two navigable delegated-child branches)"
    )


async def main(runs: Path) -> None:
    await write_single_runs(runs)
    write_torn_copy(runs / "demo_solo_chat.record", runs / "demo_torn.record")
    await write_delegation(runs)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: gen_demo_records.py <runs-dir>")
    asyncio.run(main(Path(sys.argv[1])))
