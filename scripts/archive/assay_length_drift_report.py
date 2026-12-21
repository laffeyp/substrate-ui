# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Print the tables of what `assay_length_drift.py` wrote.

For each model: the words of a reply by turn and arm, and each arm against the one that stayed
normal. Run:

    uv run python scripts/archive/assay_length_drift_report.py
    process/runs/assays/length_drift_2026-10-12
"""

from __future__ import annotations

import math
import statistics
import sys
from collections import defaultdict
from pathlib import Path

from msgspec import json

from assay_length_drift import ARMS, QUESTIONS, Row

FIXED_ARMS_FROM = 5
COMPARED_FROM = {
    name: arm.changed_at or FIXED_ARMS_FROM for name, arm in ARMS.items() if name != "normal"
}
TURNS = range(len(QUESTIONS))
T_AT_95_PERCENT = {
    2: 12.71,
    3: 4.30,
    4: 3.18,
    5: 2.78,
    6: 2.57,
    7: 2.45,
    8: 2.36,
    9: 2.31,
    10: 2.26,
}

type WordCounts = dict[tuple[str, int], list[float]]


def mean_with_interval(values: list[float]) -> tuple[float, float]:
    count = len(values)
    mean = statistics.fmean(values)
    if count < 2:
        return mean, math.nan
    return mean, T_AT_95_PERCENT.get(count, 2.0) * statistics.stdev(values) / math.sqrt(count)


def slope(points: list[tuple[int, float]]) -> float:
    mean_x = statistics.fmean(x for x, _ in points)
    mean_y = statistics.fmean(y for _, y in points)
    spread = sum((x - mean_x) ** 2 for x, _ in points)
    if not spread:
        return math.nan
    return sum((x - mean_x) * (y - mean_y) for x, y in points) / spread


def word_counts(rows: list[Row]) -> WordCounts:
    counts: WordCounts = defaultdict(list)
    for row in rows:
        counts[(row.arm, row.turn)].append(row.words)
    return counts


def sessions_line(rows: list[Row]) -> str:
    sessions: dict[str, set[int]] = defaultdict(set)
    for row in rows:
        sessions[row.arm].add(row.rep)
    counted = ", ".join(f"{arm} {len(sessions[arm])}" for arm in ARMS)
    return f"Mean words per reply (± 95% interval), by turn. Sessions per arm: {counted}.\n"


def words_cell(values: list[float]) -> str:
    if not values:
        return ""
    mean, interval = mean_with_interval(values)
    return f"{mean:.0f} ± {interval:.0f}"


def words_table(counts: WordCounts) -> list[str]:
    lines = ["| Turn | " + " | ".join(ARMS) + " |", "|---|" + "---|" * len(ARMS)]
    for turn in TURNS:
        cells = [words_cell(counts.get((arm, turn), [])) for arm in ARMS]
        lines.append(f"| {turn} | " + " | ".join(cells) + " |")
    return lines


def fractions_of_normal(counts: WordCounts, arm: str) -> list[tuple[int, float]]:
    points = []
    for turn in TURNS[COMPARED_FROM[arm] :]:
        changed, normal = counts.get((arm, turn)), counts.get(("normal", turn))
        if changed and normal and any(normal):
            points.append((turn, statistics.fmean(changed) / statistics.fmean(normal)))
    return points


def fractions_table(counts: WordCounts) -> list[str]:
    lines = [
        "Each arm as a fraction of `normal` at the same turn, over the turns after a change (from turn 5 for the fixed arms), and the slope of that fraction per turn (positive: drifting toward normal).\n",
        "| Arm | Turns | Fraction of normal | Slope per turn |",
        "|---|---|---|---|",
    ]
    for arm, start in COMPARED_FROM.items():
        points = fractions_of_normal(counts, arm)
        if points:
            fraction = statistics.fmean(share for _, share in points)
            lines.append(f"| {arm} | {start}–9 | {fraction:.2f} | {slope(points):+.3f} |")
    return lines


def model_report(rows: list[Row]) -> str:
    counts = word_counts(rows)
    heading = [f"### {rows[0].model}\n", sessions_line(rows)]
    return "\n".join([*heading, *words_table(counts), "", *fractions_table(counts), ""])


def report(folder: Path) -> str:
    rows = json.Decoder(Row)
    paths = sorted(folder.glob("*.jsonl"))
    return "\n".join(model_report(rows.decode_lines(path.read_bytes())) for path in paths)


if __name__ == "__main__":
    print(report(Path(sys.argv[1])))
