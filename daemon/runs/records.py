# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Run records on disk: names, paths, bundles, the index, and the projections the record routes answer with."""

from __future__ import annotations

import re
from pathlib import Path
from typing import TYPE_CHECKING, Any

from substrate_boundary import api, bundled

from daemon import paths
from daemon.record_io import to_builtins

if TYPE_CHECKING:
    from server import App


def _worktree_diff(wt: Path) -> dict[str, object]:
    """What the agent changed in a session worktree (`substrate.app.workspace.worktree_diff`,
    read-only).

    Only worktrees under the sessions' `wt/` folder, where the registry makes them, are served;
    any other path raises ValueError."""
    from substrate_boundary import workspace

    wt = Path(wt).expanduser().resolve()
    root = (paths.sessions_base() / "wt").resolve()
    if not wt.is_relative_to(root) or wt == root:
        raise ValueError(f"{wt} is not a session worktree")
    return workspace.worktree_diff(wt)


_SESSION_PREFIXES = (
    "launch_",
    "build_",
    "resume_",
    "s_topo_",
)  # generated runs (prunable; the stable demo_* fixtures are not). launch_, build_ and resume_
# match records already on disk; s_topo_ records come from /api/topology/<name>/run.


_SAFE_RECORD_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")


_SESSION_ID_RE = re.compile(r"^s_[0-9a-f]{8,32}$")


def _record_path(name: str) -> Path | None:
    """Resolve a record name to a path: a generated or live record under runs/ first, else a
    bundled demo record, else a session record under `sessions_base()/<session_id>/record`.

    A record name is a flat identifier: a path separator or `..` is rejected, so a request cannot
    read outside its resolved root (a traversal like `../../etc/x`). `/api/agent` and
    `/api/session` write records under `~/.substrate/sessions/<session_id>/record`, and the
    dock's `followLive` polling loop reaches them by name through `/api/records/<name>`. Only
    names matching `_SESSION_ID_RE` (`s_[0-9a-f]{8,32}`) resolve to the sessions tree, so runs/
    and bundled records win first.
    """
    if not _SAFE_RECORD_NAME.match(name) or ".." in name:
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
    """The served records: the generated non-clean runs (runs/*.record — failed/paused/broken)
    first, then the bundled clean demos."""
    local = (
        sorted(p.stem for p in paths.runs_dir().glob("*.record"))
        if paths.runs_dir().exists()
        else []
    )
    return local + bundled.names()


def _resolve_child_name(path_str: str) -> str | None:
    """The served record name for a delegate ToolResult's `child_root` (an absolute `.record`
    path), or None when the server does not serve that path.

    The path is matched against the served set and never read, so record navigation stays
    `runs/`-only and traversal-safe. A cockpit child in a session workspace is not served, so it
    resolves to None (the UI shows it display-only, not as a dead link)."""
    if not path_str:
        return None
    try:
        target = Path(path_str).resolve()
    except (OSError, ValueError):
        return None
    for name in _record_names():
        p = _record_path(name)
        if p is not None and p.resolve() == target:
            return name
    return None


def _bundles_index() -> list[dict[str, object]]:
    """The bundle catalog for the rail's four-bucket read and the daily-driver terminal's
    create-time picker, from `substrate.bundles.list_bundles()`. Response shape per bundle:

        {name, description, tools_enabled, slot_count}

    `slot_count` counts the three prose slots present (methodology, style, per_turn). A bundle
    with only methodology has slot_count=1.
    """
    list_bundles = api.list_bundles  # the public API surface only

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
    """Name, size and mtime of each event segment: an append, a roll or a close changes it."""
    out: list[tuple[str, int, int]] = []
    for seg in sorted(path.glob("events-*.jsonl")):
        try:
            st = seg.stat()
        except OSError:
            continue  # rolled or closed between glob and stat; the next request sees the new name
        out.append((seg.name, st.st_size, st.st_mtime_ns))
    return tuple(out)


def _record_summary(app: App, name: str, path: Path) -> dict[str, object]:
    """One rail row, cached by the record's segment fingerprint: run_graph and narration_summary
    run only when a segment changed."""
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
        "status": g.status,  # incomplete | paused | finalised | failed (the real run-level outcome)
        "final_reason": g.final_reason,
        "paused_on": g.paused_on,
        "total_events": s.total_events,
        "producers_failed": s.producers_failed
        + s.input_build_failures
        + s.predicate_quarantines
        + s.invalid_emissions,
        "application_events": s.application_events,
        # a prunable run (`_SESSION_PREFIXES`) is a "run"; bundled demos and the named demo_*
        # fixtures are stable "demos" (kept by the prune).
        "source": "run" if name.startswith(_SESSION_PREFIXES) else "demo",
    }
    with app.record_summary_lock:
        app.record_summary_cache[key] = (fingerprint, row)
    return row


def _records_index(app: App, exclude_sessions: bool = False) -> list[dict[str, object]]:
    """The record list for the rail: each record's run-level status and a one-glance summary, so
    a broken or paused run is flagged in the list itself.

    `exclude_sessions=True` drops records whose name starts with one of `_SESSION_PREFIXES` or
    matches `_SESSION_ID_RE` (`s_[0-9a-f]{8,32}`): the rail renders live sessions in their own
    bucket from `GET /api/session`.
    """
    out: list[dict[str, object]] = []
    for name in _record_names():
        if exclude_sessions and (name.startswith(_SESSION_PREFIXES) or _SESSION_ID_RE.match(name)):
            continue
        path = _record_path(name)
        if path is None:
            continue
        out.append(_record_summary(app, name, path))
    return out


def _io(events: list[dict[str, Any]]) -> dict[str, object]:
    """The I/O surface, derived from the record: INPUT = the seed the run
    ran on (the initial firing's resolved_input — often null for a build-parameterized topology);
    OUTPUTS = the application events as artifacts (each citing its seq); finalisation = the
    RunFinalised payload if any."""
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
    # The substrate's other designated input channel: b.baseline() -> RunStarted.payload.baseline
    # ("fixtures, seeds, environment identifiers, so every record is interpretable from a known
    # baseline"). io surfaces it, else a baseline-seeded run shows null input.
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
    """The record's structure (`api.topology_graph`), plus what the structure lens needs and the
    manifest projection leaves out: the kinds written from outside the topology,
    and the RunStarted manifest's exports, baseline and config.

    `outside` is read from the record, for any topology: a kind some trigger subscribes to that no
    producer emits, or a kind the record holds with no producer (the app's `inject_event` and a
    resume's input). Lifecycle kinds (`substrate.*`) are the runtime's and are left out."""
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


# The projections that never read an application payload: `run_graph`, `topology_graph` and
# `summary` read each frame's kind and producer and the typed lifecycle payload (`TriggerFired`,
# `ProducerStarted`, `RunStarted`'s manifest, `RunFinalised`'s reason), and `_topology_graph` adds
# RunStarted's exports, baseline and config. `narrate`, `narrate_full`, `io`, `events`, `explain`
# and the whole-run answer print or return application payloads, so they stay resolved.
_RAW_PROJECTIONS = frozenset({"run_graph", "topology_graph", "summary"})

# route name -> function(events) -> JSON-able
_PROJECTIONS = {
    "events": lambda ev: ev,
    "run_graph": lambda ev: to_builtins(api.run_graph(ev)),
    "topology_graph": _topology_graph,
    "summary": lambda ev: to_builtins(api.narration_summary(ev)),
    "narrate": lambda ev: [to_builtins(line) for line in api.narrate(ev)],
    "narrate_full": lambda ev: [to_builtins(line) for line in api.narrate(ev, lifecycle=True)],
    "io": _io,
}
