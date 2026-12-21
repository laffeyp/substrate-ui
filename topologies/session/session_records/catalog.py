# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The record catalog: which names are records, where each lies, and the list that sums them up."""

from __future__ import annotations

import re
import threading
from pathlib import Path
from typing import Any

from substrate import (
    CRCMismatchError,
    RUN_STARTED,
    RecordGapError,
    RunStatus,
    narration_summary,
    read_record,
    run_graph,
)

from topologies.session.session_management import state_folders
from topologies.session.session_records.damage import PLAIN_RECORD
from topologies.session.session_records.damage import damage_words

SAFE_RECORD_NAME = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")

SESSION_PREFIXES = (
    "launch_",
    "build_",
    "resume_",
    "s_topo_",
)

_SESSION_ID_RE = re.compile(r"^s_[0-9a-f]{8,32}$")

SegmentFingerprint = tuple[tuple[str, int, int], ...]


def _segment_fingerprint(path: Path) -> SegmentFingerprint:
    out: list[tuple[str, int, int]] = []
    for seg in sorted(path.glob("events-*.jsonl")):
        try:
            stat_result = seg.stat()
        except OSError:
            continue
        out.append((seg.name, stat_result.st_size, stat_result.st_mtime_ns))
    return tuple(out)


def _source_of(name: str) -> str:
    return "run" if name.startswith(SESSION_PREFIXES) else "demo"


def _damaged_row(name: str, damage: BaseException) -> dict[str, object]:
    return {
        "name": name,
        "run_id": "",
        "status": RunStatus.INCOMPLETE,
        "final_reason": None,
        "paused_on": None,
        "total_events": 0,
        "producers_failed": 0,
        "application_events": 0,
        "source": _source_of(name),
        "damage": damage_words(damage, PLAIN_RECORD),
    }


def _row(name: str, events: list[dict[str, Any]]) -> dict[str, object]:
    counts = narration_summary(events)
    graph = run_graph(events)
    starts = (event.get("payload") or {} for event in events if event.get("kind") == RUN_STARTED)
    first_start = next(starts, None)
    return {
        "name": name,
        "run_id": "" if first_start is None else str(first_start.get("run_id")),
        "status": graph.status,
        "final_reason": graph.final_reason,
        "paused_on": graph.paused_on,
        "total_events": counts.total_events,
        "producers_failed": counts.producers_failed
        + counts.input_build_failures
        + counts.predicate_quarantines
        + counts.invalid_emissions,
        "application_events": counts.application_events,
        "source": _source_of(name),
    }


def _is_of_a_session(name: str) -> bool:
    return name.startswith(SESSION_PREFIXES) or _SESSION_ID_RE.match(name) is not None


class RecordCatalog:
    def __init__(self) -> None:
        self._summary_cache: dict[Path, tuple[SegmentFingerprint, dict[str, object]]] = {}
        self._summary_lock = threading.Lock()

    def record_path(self, name: str) -> Path | None:
        if not SAFE_RECORD_NAME.match(name) or ".." in name:
            return None
        local = state_folders.runs_dir() / f"{name}.record"
        if local.exists():
            return local
        if _SESSION_ID_RE.match(name):
            session_record = state_folders.sessions_base() / name / "record"
            if session_record.exists():
                return session_record
        return None

    def _record_names(self) -> list[str]:
        if not state_folders.runs_dir().exists():
            return []
        return sorted(p.stem for p in state_folders.runs_dir().glob("*.record"))

    def resolve_child_name(self, path_text: str) -> str | None:
        if not path_text:
            return None
        try:
            target = Path(path_text).resolve()
        except (OSError, ValueError):
            return None
        for name in self._record_names():
            p = self.record_path(name)
            if p is not None and p.resolve() == target:
                return name
        return None

    def _record_summary(self, name: str, path: Path) -> dict[str, object]:
        key = path.resolve()
        fingerprint = _segment_fingerprint(path)
        with self._summary_lock:
            cached = self._summary_cache.get(key)
        if cached is not None and cached[0] == fingerprint:
            return {**cached[1], "name": name}
        try:
            events = list(read_record(path))
        except (RecordGapError, CRCMismatchError) as exc:
            return _damaged_row(name, exc)
        row = _row(name, events)
        with self._summary_lock:
            self._summary_cache[key] = (fingerprint, row)
        return row

    def records_index(self, *, exclude_sessions: bool = False) -> list[dict[str, object]]:
        return [
            self._record_summary(name, path)
            for name in self._record_names()
            if not (exclude_sessions and _is_of_a_session(name))
            and (path := self.record_path(name)) is not None
        ]
