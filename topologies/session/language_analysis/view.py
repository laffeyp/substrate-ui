# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The language view: the lines, warm-up lanes, shifts and changes the language page draws."""

from __future__ import annotations

import statistics
from collections.abc import Mapping
from pathlib import Path
from typing import Any

from substrate import read_record
from topologies.session.language_analysis.text_measurement.catalog import CATALOG
from topologies.session.language_analysis.text_measurement.drift import DEFAULT_DRIFT
from topologies.session.language_analysis.text_measurement.drift import warmup_span
from topologies.session.language_analysis.lines import language_lines
from topologies.session.language_analysis.settings import WATCHED
from topologies.session.session_records.session_record import is_closing_stop_reason
from topologies.session.session_vocabulary.kinds import LanguageStream
from topologies.session.events import LanguageDrift
from topologies.session.events import SessionChanged
from topologies.session.events import UserMessage


def _series_lines(lines: list[dict[str, Any]], stream: LanguageStream) -> list[dict[str, Any]]:
    if stream is LanguageStream.USER:
        return [x for x in lines if x["stream"] == LanguageStream.USER]
    by_turn: dict[int, list[dict[str, Any]]] = {}
    for x in lines:
        if x["stream"] == LanguageStream.MODEL:
            by_turn.setdefault(int(x["turn"]), []).append(x)
    out = []
    for turn in sorted(by_turn):
        replies = by_turn[turn]
        finals = [x for x in replies if is_closing_stop_reason(x.get("stop_reason"))]
        out.append((finals or replies)[-1])
    return out


def _lane(series: list[dict[str, Any]], measure: str) -> dict[str, Any]:
    points = [(x, float(v)) for x in series if (v := x["values"]["text"].get(measure)) is not None]
    values = [v for _, v in points]
    span = warmup_span(values, DEFAULT_DRIFT.warmup)
    mean = sd = None
    if span is not None:
        mean = statistics.fmean(values[:span])
        sd = statistics.stdev(values[:span])
    return {
        "warmup_span": span,
        "warmup_end_seq": points[span - 1][0]["seq"] if span is not None else None,
        "mean": mean,
        "sd": sd,
        "points": [
            {
                "seq": x["seq"],
                "turn": x["turn"],
                "value": v,
                "window": _window_value(x, measure),
                "deviation": (v - mean) / sd if mean is not None and sd else None,
            }
            for x, v in points
        ],
    }


def _window_value(line: Mapping[str, Any], measure: str) -> float | None:
    window = line["values"].get("window") or {}
    value = window.get(measure)
    if value is None:
        return None
    if CATALOG[measure].count:
        return float(value) / max(int(window.get("window_texts") or 1), 1)
    return float(value)


def language_view(record: Path) -> dict[str, Any]:
    events = list(read_record(record, resolve_blobs=True))
    lines = list(language_lines(events))
    turn = -1
    shifts: list[dict[str, Any]] = []
    changes: list[dict[str, Any]] = []
    turn_of_seq: dict[int, int] = {}
    for e in events:
        if e["kind"] == UserMessage.__name__:
            turn = int(e["payload"]["turn_index"])
        turn_of_seq[int(e["seq"])] = turn
        if e["kind"] == SessionChanged.__name__:
            changes.append({"seq": e["seq"], "turn": turn, **_payload(e)})
    for e in events:
        if e["kind"] == LanguageDrift.__name__:
            p = _payload(e)
            shifts.append({"seq": e["seq"], "turn": turn_of_seq.get(int(p["source_seq"]), -1), **p})
    lanes = {
        str(stream): {m: _lane(_series_lines(lines, stream), m) for m in WATCHED}
        for stream in (LanguageStream.USER, LanguageStream.MODEL)
    }
    return {
        "lines": lines,
        "lanes": lanes,
        "shifts": shifts,
        "changes": changes,
        "warmup": DEFAULT_DRIFT.warmup,
        "last_seq": int(events[-1]["seq"]) if events else -1,
    }


def _payload(e: Mapping[str, Any]) -> dict[str, Any]:
    return dict(e["payload"]) if isinstance(e["payload"], Mapping) else {}
