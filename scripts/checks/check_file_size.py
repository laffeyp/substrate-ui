# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Fail when a source file is over 500 lines at 100 columns and the baseline does not hold it, or
when the baseline holds a file that has shrunk well below it."""

import math
import sys
from pathlib import Path

from baselines.entries import entries_without_files, merged, read_counts, write_baseline
from source_files import absolute, source_files

BASELINE = Path(__file__).resolve().parent / "baselines" / "file_size.json"
NAME = "file_size"
LIMIT = 500
COLUMNS = 100
SLACK = 50


def file_size(path: Path) -> int:
    text = absolute(path).read_text(encoding="utf-8", errors="replace")
    return sum(max(1, math.ceil(len(line) / COLUMNS)) for line in text.splitlines())


def oversized() -> dict[str, int]:
    sizes = {path.as_posix(): file_size(path) for path in source_files()}
    return {path: size for path, size in sizes.items() if size > LIMIT}


def held_too_high(held: dict[str, int], current: dict[str, int]) -> list[str]:
    problems = []
    for path, count in sorted(held.items()):
        if not absolute(Path(path)).is_file():
            continue
        if path not in current:
            size = file_size(Path(path))
            problems.append(
                f"{path}: {size} lines at {COLUMNS} columns, no longer over {LIMIT}; drop its entry"
            )
        elif count - current[path] > SLACK:
            problems.append(
                f"{path}: {current[path]} lines at {COLUMNS} columns, "
                f"baseline {count} is {count - current[path]} too high"
            )
    return problems


def over_the_limit(held: dict[str, int], current: dict[str, int]) -> list[str]:
    problems = []
    for path, size in sorted(current.items()):
        if path not in held:
            problems.append(f"{path}: {size} lines at {COLUMNS} columns, over {LIMIT}")
        elif size > held[path]:
            problems.append(f"{path}: {size} lines at {COLUMNS} columns, baseline {held[path]}")
    return problems


def main(arguments: list[str]) -> int:
    current = oversized()
    if "--update" in arguments:
        write_baseline(BASELINE, current)
    held = merged(NAME, read_counts(BASELINE))
    problems = [
        *entries_without_files(held),
        *held_too_high(held, current),
        *over_the_limit(held, current),
    ]
    for problem in problems:
        print(problem)
    if not problems:
        print(f"check_file_size: {len(held)} files over {LIMIT} held in the baseline")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
