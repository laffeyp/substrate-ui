# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Run records on disk: names, paths, bundles, the index, and the projections the record routes
answer with."""

from __future__ import annotations

import re
from pathlib import Path
from typing import TYPE_CHECKING, Any

from substrate_boundary import api, bundled

from daemon import paths
from daemon.paths import SAFE_RECORD_NAME
from daemon.record_io import to_builtins

if TYPE_CHECKING:
    from daemon.app_state import App


def session_worktree_diff(wt: Path) -> dict[str, object]:
    from substrate_boundary import workspace

    wt = Path(wt).expanduser().resolve()
    root = (paths.sessions_base() / "wt").resolve()
    if not wt.is_relative_to(root) or wt == root:
        raise ValueError(f"{wt} is not a session worktree")
    return workspace.worktree_diff(wt)


SESSION_PREFIXES = (
    "launch_",
    "build_",
    "resume_",
    "s_topo_",
)


_SESSION_ID_RE = re.compile(r"^s_[0-9a-f]{8,32}$")


def record_path(name: str) -> Path | None:
    if not SAFE_RECORD_NAME.match(name) or ".." in name:
        return None
    local = paths.runs_dir() / f"{name}.record"
    if local.exists():
        return local
    path = bundled.record_path(name)
    if path.exists():
        return path
    if _SESSION_ID_RE.match(name):
        session_record = paths.sessions_base() / name / "record"
        if session_record.exists():
            return session_record
    return None


def _record_names() -> list[str]:
    local = (
        sorted(p.stem for p in paths.runs_dir().glob("*.record"))
        if paths.runs_dir().exists()
        else []
    )
    return local + bundled.names()


def resolve_child_name(path_str: str) -> str | None:
    if not path_str:
        return None
    try:
        target = Path(path_str).resolve()
    except (OSError, ValueError):
        return None
    for name in _record_names():
        p = record_path(name)
        if p is not None and p.resolve() == target:
            return name
    return None


def bundles_index() -> list[dict[str, object]]:
    list_bundles = api.list_bundles

    out: list[dict[str, object]] = []
    for b in list_bundles():
        prose_slots = [b.methodology, b.style, b.per_turn]
        slot_count = sum(1 for slot in prose_slots if slot)
        out.append(
            {
                "name": b.name,
                "description": b.description,
                "tools_enabled": list(b.tools_enabled),
                "slot_count": slot_count,
            }
        )
    return out


def _segment_fingerprint(path: Path) -> tuple[tuple[str, int, int], ...]:
    out: list[tuple[str, int, int]] = []
    for seg in sorted(path.glob("events-*.jsonl")):
        try:
            st = seg.stat()
        except OSError:
            continue
        out.append((seg.name, st.st_size, st.st_mtime_ns))
    return tuple(out)


def _record_summary(app: App, name: str, path: Path) -> dict[str, object]:
    key = path.resolve()
    fingerprint = _segment_fingerprint(path)
    with app.record_summary_lock:
        cached = app.record_summary_cache.get(key)
    if cached is not None and cached[0] == fingerprint:
        return {**cached[1], "name": name}
    events = list(api.read_record(path))
    s = api.narration_summary(events)
    g = api.run_graph(events)
    run_id = next(
        (
            str((e.get("payload") or {}).get("run_id"))
            for e in events
            if e.get("kind") == api.RUN_STARTED
        ),
        "",
    )
    row: dict[str, object] = {
        "name": name,
        "run_id": run_id,
        "status": g.status,
        "final_reason": g.final_reason,
        "paused_on": g.paused_on,
        "total_events": s.total_events,
        "producers_failed": s.producers_failed
        + s.input_build_failures
        + s.predicate_quarantines
        + s.invalid_emissions,
        "application_events": s.application_events,
        "source": "run" if name.startswith(SESSION_PREFIXES) else "demo",
    }
    with app.record_summary_lock:
        app.record_summary_cache[key] = (fingerprint, row)
    return row


def records_index(app: App, exclude_sessions: bool = False) -> list[dict[str, object]]:
    out: list[dict[str, object]] = []
    for name in _record_names():
        if exclude_sessions and (name.startswith(SESSION_PREFIXES) or _SESSION_ID_RE.match(name)):
            continue
        path = record_path(name)
        if path is None:
            continue
        out.append(_record_summary(app, name, path))
    return out


def _io(events: list[dict[str, Any]]) -> dict[str, object]:
    init = next(
        (
            e
            for e in events
            if e.get("kind") == api.TRIGGER_FIRED
            and (e.get("payload") or {}).get("trigger_id") == "__initial__"
        ),
        None,
    )
    seed = (init.get("payload") or {}).get("resolved_input") if init else None
    started = next((e for e in events if e.get("kind") == api.RUN_STARTED), None)
    baseline = (started.get("payload") or {}).get("baseline") if started else None
    outputs = [
        {"seq": e["seq"], "kind": e["kind"], "payload": e.get("payload")}
        for e in events
        if not str(e.get("kind", "")).startswith("substrate.")
    ]
    fin = next((e for e in events if e.get("kind") == api.RUN_FINALISED), None)
    return {
        "input": seed,
        "baseline": baseline or None,
        "outputs": outputs,
        "finalisation": (fin.get("payload") or None) if fin else None,
    }


def _topology_graph(events: list[dict[str, Any]]) -> dict[str, Any]:
    graph = to_builtins(api.topology_graph(events))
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
    started = next((e for e in events if e.get("kind") == api.RUN_STARTED), None)
    payload = (started.get("payload") or {}) if started else {}
    topology = payload.get("topology") or {}
    graph["exports"] = topology.get("exports") or []
    graph["baseline"] = payload.get("baseline") or {}
    graph["config"] = payload.get("config") or {}
    return graph


RAW_PROJECTIONS = frozenset({"run_graph", "topology_graph", "summary"})

PROJECTIONS = {
    "events": lambda ev: ev,
    "run_graph": lambda ev: to_builtins(api.run_graph(ev)),
    "topology_graph": _topology_graph,
    "summary": lambda ev: to_builtins(api.narration_summary(ev)),
    "narrate": lambda ev: [to_builtins(line) for line in api.narrate(ev)],
    "narrate_full": lambda ev: [to_builtins(line) for line in api.narrate(ev, lifecycle=True)],
    "io": _io,
}
