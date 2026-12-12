#!/usr/bin/env python3
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Generate REAL non-clean run records for the UI's §7.2 surfaces (review #32 finding 2).

The 9 bundled records are all clean/finalised, so the console's red-FAILED / cyan-PAUSED /
NOT-CLEAN branches never fire against real data. This produces three REAL records — by actually
running topologies, not hand-authoring — so §7.2 is demonstrable end-to-end and the failure-status
serialization is exercised over the wire:

  demo_failed   — a View raises -> run-level FAILED (reason=view_failure), status="failed"
  demo_paused   — pause_await_input fires -> status="paused", awaiting an external input
  demo_broken   — a Producer fails INSIDE a clean finalise -> status="finalised", producers_failed>0
                  (the finished-!=-worked case: the verdict must read NOT CLEAN)

Written to the runs directory named on the command line; nothing has a default, because each
record of the same name there is deleted first and the user's own `~/.substrate/runs` is the
server's live store (lens audit F341). The test suite generates them into its own temp state root
(tests/conftest.py). To preview them in a running console, point it at a scratch home:
    SUBSTRATE_HOME=/tmp/demo-home uv run python ../substrate-ui/gen_demo_records.py
    /tmp/demo-home/runs
"""

from __future__ import annotations

import asyncio
import shutil
from pathlib import Path
from typing import Any

from msgspec import Struct
from substrate_boundary import (
    Initial,
    Producer,
    Runtime,
    Subscription,
    Topology,
    View,
    ViewName,
    pause_await_input,
    quiescence,
    threshold_count,
)
from substrate_boundary import SUBSTRATE_LAUNCH_VARS, TaskTable, Tool, file_and_shell_suite

from demo_topologies import resumable_topology, scripted_calls_topology


class Ping(Struct, frozen=True):
    n: int


class Num(Struct, frozen=True):
    n: int


class Message(Struct, frozen=True):
    text: str


async def assistant(inp: Any) -> Any:
    prompt = (inp or {}).get("prompt", "")
    yield Message(text=f"Three bullets on: {prompt[:40]} — (1) cause (2) impact (3) fix.")


_assistant: Producer[Any, Any] = Producer(assistant, (Message,))

# The base case: one Producer, a real INPUT seed in -> one Message out. Gives the I/O surface
# a record with a non-empty resolved_input to render as the input document.
topo_solo = Topology(
    producers=(_assistant,),
    initial=(Initial(_assistant, {"prompt": "Summarize the Q3 incident report"}),),
    # the known-baseline channel (fixtures/seeds)
    baseline={"dataset": "q3_incidents", "seed": 42},
    termination=threshold_count("Message", 1),
)


def topo_seq(values: list[int]) -> Topology:
    """A tiny deterministic topology emitting a fixed sequence — two runs with different sequences
    diverge at the first differing event (a real mid-run D-8 divergence for the diff surface)."""

    async def emitter(_inp: Any) -> Any:
        for v in values:
            yield Num(n=v)

    producer: Producer[Any, Any] = Producer(emitter, (Num,))
    return Topology(
        producers=(producer,),
        initial=(Initial(producer, None),),
        termination=threshold_count("Num", len(values)),
    )


async def pinger(_inp: Any) -> Any:
    yield Ping(n=1)


async def boomer(_inp: Any) -> Any:
    raise RuntimeError("ResponderUnavailable: connection refused")
    yield Ping(n=1)  # unreachable; makes this an async generator


class BoomView:
    """A View whose update() raises — the run dies with reason=view_failure (a run-level
    failure)."""

    subscription = Subscription(kinds=frozenset({"Ping"}))
    deterministic = False

    def update(self, event: Any) -> None:
        raise RuntimeError("view aggregation failed")

    def value(self) -> Any:
        return None


_pinger: Producer[Any, Any] = Producer(pinger, (Ping,))
_boomer: Producer[Any, Any] = Producer(boomer, (Ping,))

topo_failed = Topology(
    producers=(_pinger,),
    views=(View(ViewName("boom"), BoomView, lambda raw: raw),),
    initial=(Initial(_pinger, None),),
    termination=quiescence(),
)

topo_paused = Topology(
    producers=(_pinger,),
    initial=(Initial(_pinger, None),),
    termination=pause_await_input(when=lambda ctx: True, resume_condition="HumanApproval"),
)

topo_broken = Topology(
    producers=(_boomer,),
    initial=(Initial(_boomer, None),),
    termination=quiescence(),
)


async def main(runs: Path) -> None:
    RUNS = runs
    specs = [
        ("demo_failed", topo_failed, False),
        ("demo_paused", topo_paused, True),  # pause is a persistent-bus operation
        ("demo_broken", topo_broken, False),
        # a diverging pair for the diff surface: same topology, sequences differ at the 3rd event.
        ("demo_diff_a", topo_seq([1, 2, 3]), False),
        ("demo_diff_b", topo_seq([1, 2, 9]), False),
        (
            "demo_solo_chat",
            topo_solo,
            False,
        ),  # a real input seed -> one Message out (for the I/O surface)
        (
            "demo_resumable",
            resumable_topology(),
            True,
        ),  # pauses awaiting approval -> resumable (control)
    ]
    for name, topo, persistent in specs:
        root = RUNS / f"{name}.record"
        if root.exists():
            shutil.rmtree(root)
        root.parent.mkdir(parents=True, exist_ok=True)
        result = await Runtime(root, persistent=persistent).run(topo)
        for lock in root.rglob(".lock"):
            lock.unlink()
        print(f"  {name:14} -> status={result.status}")

    # a deliberately TORN record (no terminal RunFinalised) — so the static-incomplete / torn
    # rendering is testable (amber "INCOMPLETE", never "LIVE" since it isn't being written). Built
    # by running a clean topology, then dropping its terminal frame (review #36).
    src, torn = RUNS / "demo_solo_chat.record", RUNS / "demo_torn.record"
    if torn.exists():
        shutil.rmtree(torn)
    shutil.copytree(src, torn)
    seg = next(torn.glob("events-*.jsonl"))
    lines = [ln for ln in seg.read_text().splitlines() if ln.strip()]
    while lines and "RunFinalised" in lines[-1]:
        lines.pop()  # drop the terminal -> a record with no RunFinalised = torn/incomplete
    seg.write_text("\n".join(lines) + "\n")
    print(f"  demo_torn      -> truncated to {len(lines)} frames (no terminal)")

    # W2.2: a delegate PARENT that splits its task across TWO children (the plan's scenario), each a
    # real tool_loop run that lists the runs folder. The scripted `delegate` tool's ToolResult
    # carries each child's ABSOLUTE record path as `child_root` — the shape a real delegate emits.
    # Both children live under runs/ (served), so the server's resolve_child_name matches each
    # child_root -> a name and the UI renders TWO navigable child branches, one per delegation.
    children = []
    for cn in ("demo_delegate_child", "demo_delegate_child2"):
        c = RUNS / f"{cn}.record"
        if c.exists():
            shutil.rmtree(c)
        suite = file_and_shell_suite(
            RUNS,
            owner="demo",
            tasks=TaskTable(RUNS / "bash"),
            environment_exclusions=SUBSTRATE_LAUNCH_VARS,
        )
        listing = {"list_dir": suite["list_dir"]}
        await Runtime(c).run(scripted_calls_topology([("list_dir", {"path": "."})], listing))
        for lock in c.rglob(".lock"):
            lock.unlink()
        children.append(c)

    calls = {"n": 0}

    def _demo_delegate(_args: list[Any]) -> dict[str, Any]:
        i = min(calls["n"], len(children) - 1)
        calls["n"] += 1
        return {"answer": "20", "child_root": str(children[i].resolve()), "steps": 2}

    delegate_tool = Tool(
        "delegate",
        "delegate(task) -> {answer, child_root, steps}: hand a subtask to a child agent (SIDE EFFECT)",
        False,
        _demo_delegate,
        {"type": "object", "properties": {"task": {"type": "string"}}, "required": ["task"]},
    )
    parent = RUNS / "demo_delegate.record"
    if parent.exists():
        shutil.rmtree(parent)
    await Runtime(parent).run(
        scripted_calls_topology(
            [("delegate", {"task": "compute (2+3)*4"}), ("delegate", {"task": "compute (4+1)*4"})],
            {"delegate": delegate_tool},
        )
    )
    for lock in parent.rglob(".lock"):
        lock.unlink()
    print(
        "  demo_delegate  -> parent splits across TWO children (two navigable delegated-child branches)"
    )


if __name__ == "__main__":
    import sys

    if len(sys.argv) != 2:
        sys.exit("usage: gen_demo_records.py <runs-dir>")
    asyncio.run(main(Path(sys.argv[1])))
