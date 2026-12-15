# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The record catalog: which names are records, where each lies, and the list that sums them up."""

from __future__ import annotations

import re
import threading
from pathlib import Path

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
            return {
                "name": name,
                "run_id": "",
                "status": RunStatus.INCOMPLETE,
                "final_reason": None,
                "paused_on": None,
                "total_events": 0,
                "producers_failed": 0,
                "application_events": 0,
                "source": "run" if name.startswith(SESSION_PREFIXES) else "demo",
                "damage": damage_words(exc, PLAIN_RECORD),
            }
        s = narration_summary(events)
        g = run_graph(events)
        run_id = next(
            (
                str((e.get("payload") or {}).get("run_id"))
                for e in events
                if e.get("kind") == RUN_STARTED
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
        with self._summary_lock:
            self._summary_cache[key] = (fingerprint, row)
        return row

    def records_index(self, exclude_sessions: bool = False) -> list[dict[str, object]]:
        out: list[dict[str, object]] = []
        for name in self._record_names():
            if exclude_sessions and (
                name.startswith(SESSION_PREFIXES) or _SESSION_ID_RE.match(name)
            ):
                continue
            path = self.record_path(name)
            if path is None:
                continue
            out.append(self._record_summary(name, path))
        return out
