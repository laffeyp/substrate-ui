# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The language view: the lines, warm-up lanes, shifts and changes the language page draws."""

from __future__ import annotations

import statistics
from collections import defaultdict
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
    of_stream = [line for line in lines if line["stream"] == stream]
    if stream is LanguageStream.USER:
        return of_stream
    by_turn: defaultdict[int, list[dict[str, Any]]] = defaultdict(list)
    for line in of_stream:
        by_turn[int(line["turn"])].append(line)
    return [_final_line(by_turn[turn]) for turn in sorted(by_turn)]


def _final_line(replies: list[dict[str, Any]]) -> dict[str, Any]:
    finals = [line for line in replies if is_closing_stop_reason(line.get("stop_reason"))]
    return (finals or replies)[-1]


def _lane(series: list[dict[str, Any]], measure: str) -> dict[str, Any]:
    points = [
        (line, float(value))
        for line in series
        if (value := line["values"]["text"].get(measure)) is not None
    ]
    values = [value for _, value in points]
    span = warmup_span(values, DEFAULT_DRIFT.warmup)
    mean = statistics.fmean(values[:span]) if span is not None else None
    deviation = statistics.stdev(values[:span]) if span is not None else None
    return {
        "warmup_span": span,
        "warmup_end_seq": points[span - 1][0]["seq"] if span is not None else None,
        "mean": mean,
        "sd": deviation,
        "points": [
            {
                "seq": line["seq"],
                "turn": line["turn"],
                "value": value,
                "window": _window_value(line, measure),
                "deviation": (value - mean) / deviation if mean is not None and deviation else None,
            }
            for line, value in points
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
    turns = _turn_by_seq(events)
    return {
        "lines": lines,
        "lanes": _lanes(lines),
        "shifts": [
            {
                "seq": event["seq"],
                "turn": turns.get(int(event["payload"]["source_seq"]), -1),
                **event["payload"],
            }
            for event in events
            if event["kind"] == LanguageDrift.__name__
        ],
        "changes": [
            {"seq": event["seq"], "turn": turns[int(event["seq"])], **event["payload"]}
            for event in events
            if event["kind"] == SessionChanged.__name__
        ],
        "warmup": DEFAULT_DRIFT.warmup,
        "last_seq": int(events[-1]["seq"]) if events else -1,
    }


def _turn_by_seq(events: list[dict[str, Any]]) -> dict[int, int]:
    turn = -1
    turns: dict[int, int] = {}
    for event in events:
        if event["kind"] == UserMessage.__name__:
            turn = int(event["payload"]["turn_index"])
        turns[int(event["seq"])] = turn
    return turns


def _lanes(lines: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    lanes: dict[str, dict[str, Any]] = {}
    for stream in (LanguageStream.USER, LanguageStream.MODEL):
        series = _series_lines(lines, stream)
        lanes[str(stream)] = {measure: _lane(series, measure) for measure in WATCHED}
    return lanes
