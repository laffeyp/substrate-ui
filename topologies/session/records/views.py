# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The record Views the daemon serves by name: each projection of a record's events."""

from __future__ import annotations

from typing import Any

import msgspec
from substrate import (
    RUN_FINALISED,
    RUN_STARTED,
    TRIGGER_FIRED,
    narrate,
    narration_summary,
    run_graph,
    topology_graph,
)


def _io(events: list[dict[str, Any]]) -> dict[str, object]:
    init = next(
        (
            e
            for e in events
            if e.get("kind") == TRIGGER_FIRED
            and (e.get("payload") or {}).get("trigger_id") == "__initial__"
        ),
        None,
    )
    seed = (init.get("payload") or {}).get("resolved_input") if init else None
    started = next((e for e in events if e.get("kind") == RUN_STARTED), None)
    baseline = (started.get("payload") or {}).get("baseline") if started else None
    outputs = [
        {"seq": e["seq"], "kind": e["kind"], "payload": e.get("payload")}
        for e in events
        if not str(e.get("kind", "")).startswith("substrate.")
    ]
    fin = next((e for e in events if e.get("kind") == RUN_FINALISED), None)
    return {
        "input": seed,
        "baseline": baseline or None,
        "outputs": outputs,
        "finalisation": (fin.get("payload") or None) if fin else None,
    }


def _topology_graph(events: list[dict[str, Any]]) -> dict[str, Any]:
    graph = msgspec.to_builtins(topology_graph(events))
    if not isinstance(graph, dict):
        raise TypeError(f"topology_graph projected to {type(graph).__name__}, not an object")
    emitted = {k for p in graph.get("producers", []) for k in p.get("emits", [])}
    subscribed = {k for t in graph.get("triggers", []) for k in t.get("on", [])}
    unproduced = {
        str(e.get("kind"))
        for e in events
        if e.get("producer") is None and not str(e.get("kind", "")).startswith("substrate.")
    }
    outside = {k for k in subscribed if k not in emitted} | unproduced
    graph["outside"] = sorted(k for k in outside if not k.startswith("substrate."))
    started = next((e for e in events if e.get("kind") == RUN_STARTED), None)
    payload = (started.get("payload") or {}) if started else {}
    topology = payload.get("topology") or {}
    graph["exports"] = topology.get("exports") or []
    graph["baseline"] = payload.get("baseline") or {}
    graph["config"] = payload.get("config") or {}
    return graph


RAW_PROJECTIONS = frozenset({"run_graph", "topology_graph", "summary"})

PROJECTIONS = {
    "events": lambda ev: ev,
    "run_graph": lambda ev: msgspec.to_builtins(run_graph(ev)),
    "topology_graph": _topology_graph,
    "summary": lambda ev: msgspec.to_builtins(narration_summary(ev)),
    "narrate": lambda ev: [msgspec.to_builtins(line) for line in narrate(ev)],
    "narrate_full": lambda ev: [msgspec.to_builtins(line) for line in narrate(ev, lifecycle=True)],
    "io": _io,
}
