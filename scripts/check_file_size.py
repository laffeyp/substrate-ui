# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Fail when a source file is over 500 lines at 100 columns and the baseline does not hold it."""

import json
import math
import sys
from pathlib import Path

from baselines.entries import entries_without_files, merged
from source_files import absolute, source_files

BASELINE = Path(__file__).resolve().parent / "baselines" / "file_size.json"
NAME = "file_size"
LIMIT = 500
COLUMNS = 100


def file_size(path: Path) -> int:
    """The lines of a file, each line counting `max(1, ceil(columns / 100))`."""
    text = absolute(path).read_text(encoding="utf-8", errors="replace")
    return sum(max(1, math.ceil(len(line) / COLUMNS)) for line in text.splitlines())


def oversized() -> dict[str, int]:
    sizes = {path.as_posix(): file_size(path) for path in source_files()}
    return {path: size for path, size in sizes.items() if size > LIMIT}


def main(arguments: list[str]) -> int:
    current = oversized()
    if "--update" in arguments:
        BASELINE.write_text(json.dumps(current, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    shared = json.loads(BASELINE.read_text(encoding="utf-8")) if BASELINE.exists() else {}
    held = merged(NAME, shared)
    problems = entries_without_files(held)
    for path, size in sorted(current.items()):
        if path not in held:
            problems.append(f"{path}: {size} lines at {COLUMNS} columns, over {LIMIT}")
        elif size > held[path]:
            problems.append(f"{path}: {size} lines at {COLUMNS} columns, baseline {held[path]}")
    for problem in problems:
        print(problem)
    if not problems:
        print(f"check_file_size: {len(held)} files over {LIMIT} held in the baseline")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
