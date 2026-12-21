# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The record routes: the list and the reads, diffs, bundles, assays, and the runs cleared."""

from __future__ import annotations

import shutil
from pathlib import Path
from typing import TYPE_CHECKING, Any
from urllib.parse import parse_qs, urlparse

import msgspec
from substrate import (
    RUN_STARTED,
    CRCMismatchError,
    ProducerNotFoundError,
    RecordGapError,
    SequenceOutOfRangeError,
    describe_error,
    explain_producer,
    first_divergence,
    run_graph,
    trace_ancestry,
)
from substrate_assays.assay_format import read_meta, read_report, read_rows, report_path

from backend.exchange import Exchange
from backend.paths import bench_results
from topologies.session.prompt_assembly.guidance_bundles.bundles import bundles_index
from topologies.session.session_management import state_folders
from topologies.session.session_records.catalog import SAFE_RECORD_NAME, SESSION_PREFIXES
from topologies.session.session_records.damage import PLAIN_RECORD, damage_words
from topologies.session.session_records.views import PROJECTIONS, read_events_for
from topologies.session.workspace_access.git_rules import session_worktree_diff

if TYPE_CHECKING:
    from backend.app_state import App

_YES_WORDS = ("1", "true", "yes")


def _asked(exchange: Exchange, key: str) -> str:
    return parse_qs(urlparse(exchange.path).query).get(key, [""])[0]


def _assay_row(cells: Path) -> dict[str, object]:
    try:
        meta, rows = read_meta(cells), read_rows(cells)
    except (OSError, ValueError):
        meta, rows = {}, []
    return {
        "name": cells.stem,
        "fingerprint": meta.get("config_fp"),
        "strong_model": meta.get("strong_model"),
        "weak_models": meta.get("weak_models"),
        "margin": meta.get("margin"),
        "trials": meta.get("trials"),
        "n_cells": len(rows),
        "arms": sorted({str(row.get("arm")) for row in rows}),
    }


def _assay_report(app: App, name: str) -> dict[str, object] | None:
    cells = bench_results() / f"{name}.jsonl"
    if not SAFE_RECORD_NAME.match(name) or not cells.exists() or not report_path(cells).exists():
        return None
    modified = report_path(cells).stat().st_mtime
    known_modified, known = app.assay_cache.get(name, (None, None))
    if known_modified == modified:
        return known
    stored = read_report(cells)
    if stored is None:
        return None
    report: dict[str, object] = {
        "name": name,
        "meta": stored["meta"],
        "report": stored["report"],
    }
    app.assay_cache[name] = (modified, report)
    return report


def _may_go(app: App, record: Path) -> bool:
    return record.stem.startswith(SESSION_PREFIXES) and not app.one_shot_runs.is_live(record.stem)


def _remove(record: Path) -> bool:
    try:
        shutil.rmtree(record)
    except OSError:
        return False
    return True


def runs_clear(exchange: Exchange) -> None:
    records = sorted(state_folders.runs_dir().glob("*.record"))
    removed = sum(_remove(record) for record in records if _may_go(exchange.app, record))
    exchange.json({"removed": removed, "kept": len(records) - removed})


def _whole_record(name: str, events: list[dict[str, Any]]) -> dict[str, object]:
    starts = (event for event in events if event.get("kind") == RUN_STARTED)
    started = next(starts, {}).get("payload") or {}
    return {
        "name": name,
        "status": run_graph(events).status,
        "events": events,
        "manifest": started.get("topology"),
    }


def record_get(exchange: Exchange, rest: str) -> None:
    name, *parts = rest.split("/")
    record = exchange.app.records.record_path(name)
    if record is None:
        exchange.error(404, f"no record {name!r}")
        return
    projection = parts[0] if parts else ""
    try:
        events = read_events_for(projection, record)
    except (RecordGapError, CRCMismatchError) as exc:
        exchange.record_torn(damage_words(exc, PLAIN_RECORD))
        return
    if not parts:
        exchange.json(_whole_record(name, events))
        return
    if projection == "explain" and len(parts) > 1:
        _explain(exchange, events, parts[1])
        return
    project = PROJECTIONS.get(projection)
    if project is None:
        exchange.error(404, f"unknown projection {projection!r}")
        return
    answer = project(events)
    if projection == "run_graph" and isinstance(answer, dict):
        answer["live"] = exchange.app.one_shot_runs.is_live(name)
    exchange.json(answer)


def records_diff(exchange: Exchange, query: dict[str, list[str]]) -> None:
    one, other = query.get("a", [""])[0], query.get("b", [""])[0]
    records = exchange.app.records
    one_record, other_record = records.record_path(one), records.record_path(other)
    if one_record is None or other_record is None:
        exchange.error(404, f"unknown record(s): {one!r} / {other!r}")
        return
    divergence = first_divergence(one_record, other_record)
    if divergence is None:
        exchange.json({"a": one, "b": other, "equivalent": True})
        return
    found = msgspec.to_builtins(divergence)
    exchange.json({"a": one, "b": other, "equivalent": False, "divergence": found})


def _explain(exchange: Exchange, events: list[dict[str, Any]], producer: str) -> None:
    try:
        explanation = explain_producer(events, producer)
        ancestry = trace_ancestry(events, producer)
    except (ProducerNotFoundError, SequenceOutOfRangeError) as exc:
        exchange.error(404, str(exc))
        return
    exchange.json(
        {
            "explanation": msgspec.to_builtins(explanation),
            "ancestry": [msgspec.to_builtins(step) for step in ancestry],
        }
    )


def records_list(exchange: Exchange) -> None:
    exclude_sessions = _asked(exchange, "exclude_sessions").lower() in _YES_WORDS
    exchange.json(exchange.app.records.records_index(exclude_sessions=exclude_sessions))


def bundles_list(exchange: Exchange) -> None:
    exchange.json(bundles_index())


def worktree_diff_get(exchange: Exchange) -> None:
    try:
        exchange.json(session_worktree_diff(Path(_asked(exchange, "path"))))
    except Exception as exc:  # noqa: BLE001 — whatever git or the folder raises is the answer's text
        exchange.json({"error": describe_error(exc), "diff": "", "files": []})


def assays_list(exchange: Exchange) -> None:
    exchange.json([_assay_row(cells) for cells in sorted(bench_results().glob("*.jsonl"))])


def assay_get(exchange: Exchange, name: str) -> None:
    report = _assay_report(exchange.app, name)
    if report is None:
        exchange.json({"error": f"no assay {name!r}"}, 404)
        return
    exchange.json(report)


def child_name_get(exchange: Exchange) -> None:
    exchange.json({"name": exchange.app.records.resolve_child_name(_asked(exchange, "path"))})
