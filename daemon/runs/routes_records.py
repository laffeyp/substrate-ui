# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The record routes: the list and the reads, diffs, bundles, assays, and the runs cleared."""

from __future__ import annotations

import shutil
from pathlib import Path
from typing import TYPE_CHECKING
from urllib.parse import parse_qs, urlparse

from substrate_boundary import api
from daemon import paths
from daemon.exchange import Exchange
from daemon.paths import bench_results
from daemon.record_io import to_builtins
from daemon.runs.applications import run_is_live
from daemon.runs.records import (
    PROJECTIONS,
    RAW_PROJECTIONS,
    SAFE_RECORD_NAME,
    SESSION_PREFIXES,
    bundles_index,
    record_path,
    records_index,
    resolve_child_name,
    session_worktree_diff,
)

if TYPE_CHECKING:
    from daemon.app_state import App


def _assays_index() -> list[dict[str, object]]:
    from substrate_boundary import read_meta, read_rows

    out: list[dict[str, object]] = []
    br = bench_results()
    if not br.exists():
        return out
    for cells in sorted(br.glob("*.jsonl")):
        try:
            meta, rows = read_meta(cells), read_rows(cells)
        except Exception:  # noqa: BLE001 — a malformed/partial file shows empty, never crashes the rail
            meta, rows = {}, []
        out.append(
            {
                "name": cells.stem,
                "fingerprint": meta.get("config_fp"),
                "strong_model": meta.get("strong_model"),
                "weak_models": meta.get("weak_models"),
                "margin": meta.get("margin"),
                "trials": meta.get("trials"),
                "n_cells": len(rows),
                "arms": sorted({str(r.get("arm")) for r in rows}),
            }
        )
    return out


def _assay_report(app: App, name: str) -> dict[str, object]:
    from substrate_boundary import read_report, report_path

    cells = bench_results() / f"{name}.jsonl"
    missing: dict[str, object] = {"error": f"no assay {name!r}"}
    if not SAFE_RECORD_NAME.match(name) or not cells.exists() or not report_path(cells).exists():
        return missing
    mtime = report_path(cells).stat().st_mtime
    cached = app.assay_cache.get(name)
    if cached and cached[0] == mtime:
        return cached[1]
    stored = read_report(cells)
    if stored is None:
        return missing
    result: dict[str, object] = {
        "name": name,
        "meta": stored["meta"],
        "report": stored["report"],
    }
    app.assay_cache[name] = (mtime, result)
    return result


def runs_clear(h: Exchange) -> None:

    live = {name for name in h.app.topology_runs if run_is_live(h.app, name)}
    removed, kept = 0, 0
    if paths.runs_dir().exists():
        for rec in sorted(paths.runs_dir().glob("*.record")):
            if not rec.stem.startswith(SESSION_PREFIXES) or rec.stem in live:
                kept += 1
                continue
            try:
                shutil.rmtree(rec)
                removed += 1
            except OSError:
                kept += 1
    h.json({"removed": removed, "kept": kept})


def record_get(h: Exchange, rest: str) -> None:
    parts = rest.split("/")
    name = parts[0]
    record = record_path(name)
    if record is None:
        h.error(404, f"no record {name!r}")
        return
    route = parts[1] if len(parts) > 1 else ""
    events = list(api.read_record(record, resolve_blobs=route not in RAW_PROJECTIONS))
    if len(parts) == 1:
        manifest = next(
            (
                (e.get("payload") or {}).get("topology")
                for e in events
                if e.get("kind") == api.RUN_STARTED
            ),
            None,
        )
        g = api.run_graph(events)
        h.json(
            {
                "name": name,
                "status": g.status,
                "events": events,
                "manifest": manifest,
            }
        )
        return
    sub = route
    if sub == "explain" and len(parts) >= 3:
        _explain(h, name, events, parts[2])
        return
    proj = PROJECTIONS.get(sub)
    if proj is None:
        h.error(404, f"unknown projection {sub!r}")
        return
    out = proj(events)
    if sub == "run_graph" and isinstance(out, dict):
        out["live"] = run_is_live(h.app, name)
    h.json(out)


def records_diff(h: Exchange, q: dict[str, list[str]]) -> None:
    a, b = q.get("a", [""])[0], q.get("b", [""])[0]
    pa, pb = record_path(a), record_path(b)
    if pa is None or pb is None:
        h.error(404, f"unknown record(s): {a!r} / {b!r}")
        return
    div = api.first_divergence(pa, pb)
    if div is None:
        h.json({"a": a, "b": b, "equivalent": True})
    else:
        h.json({"a": a, "b": b, "equivalent": False, "divergence": to_builtins(div)})


def _explain(h: Exchange, name: str, events: list[dict[str, object]], producer: str) -> None:
    try:
        exp = api.explain_producer(events, producer)
        chain = api.trace_ancestry(events, producer)
    except (api.ProducerNotFound, api.SequenceOutOfRange) as exc:
        h.error(404, str(exc))
        return
    h.json({"explanation": to_builtins(exp), "ancestry": [to_builtins(e) for e in chain]})


def records_list(h: Exchange) -> None:
    q = parse_qs(urlparse(h.path).query)
    exclude = (q.get("exclude_sessions", ["false"])[0] or "false").lower() in (
        "1",
        "true",
        "yes",
    )
    h.json(records_index(h.app, exclude_sessions=exclude))


def bundles_list(h: Exchange) -> None:
    h.json(bundles_index())


def worktree_diff_get(h: Exchange) -> None:
    wt = parse_qs(urlparse(h.path).query).get("path", [""])[0]
    try:
        h.json(session_worktree_diff(Path(wt)))
    except Exception as exc:  # noqa: BLE001 — not a worktree / git issue -> typed error
        h.json({"error": api.describe_error(exc), "diff": "", "files": []})


def assays_list(h: Exchange) -> None:
    h.json(_assays_index())


def assay_get(h: Exchange, name: str) -> None:
    res = _assay_report(h.app, name)
    h.json(res, 404 if "error" in res else 200)


def child_name_get(h: Exchange) -> None:
    cp = parse_qs(urlparse(h.path).query).get("path", [""])[0]
    h.json({"name": resolve_child_name(cp)})
