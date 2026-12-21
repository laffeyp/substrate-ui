# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Print how the Page-Hinkley test does on made-up series, and the default chosen from that.

The series are independent N(0, 1) values, so delta and lambda are in standard deviations:
- no change: 50 values, and 200 values;
- a step of 0.5, 1 or 2 SD at value 25 of 75;
- a ramp from value 25 that rises 2 SD over the other 50 values.

For each setting the table gives the rate of false alarms, which is the share of series without a
change that have an alarm. For each change it gives the share found, with the first alarm within 25
values of the change and none before it, and the median delay of those.

The rule was fixed before the table was computed: among the settings with a rate of false alarms of
at most 0.05 on 50 values, the default finds the most steps of 1 SD; a tie goes to the smaller
median delay, then to the longer warm-up.

Usage: language_drift_table.py [runs]   (default 4000; prints markdown)
"""

from __future__ import annotations

import itertools
import random
import statistics
import sys
from collections.abc import Callable
from pathlib import Path
from typing import NamedTuple

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from topologies.session.language_analysis.text_measurement.drift import DriftParams, detect

DELTAS = (0.05, 0.1, 0.25, 0.5)
THRESHOLDS = (3.0, 5.0, 8.0, 10.0, 12.0, 16.0)
WARMUPS = (5, 10, 20)
CHANGE_AT, LENGTH, WINDOW = 25, 75, 25
HEADER = (
    "| warm-up | δ | λ | false alarms, 50 | false alarms, 200 "
    "| 0.5 SD step | 1 SD step | 2 SD step | 2 SD ramp |\n"
    "|---|---|---|---|---|---|---|---|---|"
)

type Shift = Callable[[int], float]


class Detection(NamedTuple):
    rate: float
    median_delay: float | None

    def cell(self) -> str:
        if self.median_delay is None:
            return f"{self.rate:.2f}"
        return f"{self.rate:.2f} ({self.median_delay:g})"


class Measurement(NamedTuple):
    setting: DriftParams
    false_alarms_in_50: float
    false_alarms_in_200: float
    half_step: Detection
    one_step: Detection
    two_step: Detection
    ramp: Detection

    def row(self) -> str:
        changes = (self.half_step, self.one_step, self.two_step, self.ramp)
        cells = " | ".join(change.cell() for change in changes)
        return (
            f"| {self.setting.warmup} | {self.setting.delta} | {self.setting.threshold:g} "
            f"| {self.false_alarms_in_50:.3f} | {self.false_alarms_in_200:.3f} | {cells} |"
        )

    def rank(self) -> tuple[float, float, int]:
        delay = self.one_step.median_delay
        return self.one_step.rate, -(99 if delay is None else delay), self.setting.warmup


def step(size: float) -> Shift:
    return lambda index: size if index >= CHANGE_AT else 0.0


def ramp(size: float) -> Shift:
    return lambda index: size * max(0, index - CHANGE_AT + 1) / (LENGTH - CHANGE_AT)


class Experiment:
    def __init__(self, setting: DriftParams, runs: int, source: random.Random) -> None:
        self._setting = setting
        self._runs = runs
        self._source = source

    def measure(self) -> Measurement:
        return Measurement(
            self._setting,
            self._false_alarm_rate(50),
            self._false_alarm_rate(200),
            self._detection(step(0.5)),
            self._detection(step(1.0)),
            self._detection(step(2.0)),
            self._detection(ramp(2.0)),
        )

    def _false_alarm_rate(self, length: int) -> float:
        firsts = [self._first_alarm(length, lambda _index: 0.0) for _ in range(self._runs)]
        return sum(first is not None for first in firsts) / self._runs

    def _detection(self, shift: Shift) -> Detection:
        firsts = [self._first_alarm(LENGTH, shift) for _ in range(self._runs)]
        found = range(CHANGE_AT, CHANGE_AT + WINDOW)
        delays = [first - CHANGE_AT for first in firsts if first is not None and first in found]
        return Detection(len(delays) / self._runs, statistics.median(delays) if delays else None)

    def _first_alarm(self, length: int, shift: Shift) -> int | None:
        series = [self._source.gauss(0, 1) + shift(index) for index in range(length)]
        alarms = detect(series, self._setting)
        return alarms[0].index if alarms else None


def settings() -> list[DriftParams]:
    return [
        DriftParams(delta=delta, threshold=threshold, warmup=warmup)
        for warmup, delta, threshold in itertools.product(WARMUPS, DELTAS, THRESHOLDS)
    ]


def random_source(setting: DriftParams) -> random.Random:
    seed = hash((setting.warmup, setting.delta, setting.threshold)) & 0xFFFF
    return random.Random(seed)  # noqa: S311


def choice_line(measurements: list[Measurement]) -> str:
    quiet = [measured for measured in measurements if measured.false_alarms_in_50 <= 0.05]
    best = max(quiet, key=Measurement.rank)
    return (
        f"\nChosen: delta {best.setting.delta}, lambda {best.setting.threshold:g}, "
        f"warm-up {best.setting.warmup}: false alarms {best.false_alarms_in_50:.3f} over "
        f"50 values, 1 SD step found {best.one_step.rate:.2f} of the time, "
        f"median delay {best.one_step.median_delay:g}."
    )


def main(arguments: list[str]) -> None:
    runs = int(arguments[0]) if arguments else 4000
    measurements = [
        Experiment(setting, runs, random_source(setting)).measure() for setting in settings()
    ]
    print(f"{runs} series per cell; seeds fixed per setting.\n")
    print(HEADER)
    for measured in measurements:
        print(measured.row())
    print(choice_line(measurements))


if __name__ == "__main__":
    main(sys.argv[1:])
