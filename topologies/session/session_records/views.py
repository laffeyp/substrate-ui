# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The record Views the daemon serves by name: each projection of a record's events."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import msgspec
from substrate import (
    RUN_FINALISED,
    RUN_STARTED,
    TRIGGER_FIRED,
    narrate,
    narration_summary,
    read_record,
    resolve_blob_payload,
    run_graph,
    topology_graph,
)
from topologies.session.events import SessionStarted


def _first_payload(events: list[dict[str, Any]], kind: str) -> dict[str, Any]:
    first = next((event for event in events if event.get("kind") == kind), None)
    return (first or {}).get("payload") or {}


def _baseline(events: list[dict[str, Any]]) -> dict[str, Any]:
    recorded = (
        _first_payload(events, kind).get("baseline")
        for kind in (SessionStarted.__name__, RUN_STARTED)
    )
    return next((baseline for baseline in recorded if baseline), {})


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
    outputs = [
        {"seq": e["seq"], "kind": e["kind"], "payload": e.get("payload")}
        for e in events
        if not str(e.get("kind", "")).startswith("substrate.")
    ]
    return {
        "input": seed,
        "baseline": _baseline(events) or None,
        "outputs": outputs,
        "finalisation": _first_payload(events, RUN_FINALISED) or None,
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
    started = _first_payload(events, RUN_STARTED)
    graph["exports"] = (started.get("topology") or {}).get("exports") or []
    graph["baseline"] = _baseline(events)
    graph["config"] = started.get("config") or {}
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


def _with_its_payload(event: dict[str, Any], record_root: Path) -> dict[str, Any]:
    return {**event, "payload": resolve_blob_payload(event["payload"], record_root)}


def read_events_for(projection: str, record_root: Path) -> list[dict[str, Any]]:
    if projection not in RAW_PROJECTIONS:
        return list(read_record(record_root, resolve_blobs=True))
    return [
        _with_its_payload(event, record_root) if event["kind"] == SessionStarted.__name__ else event
        for event in read_record(record_root)
    ]
