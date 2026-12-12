# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Fail when a repository's E501 exemption list grows.

The lists are the `per-file-ignores` entries that name E501 in substrate-ui's `ruff.toml` and in
substrate's `pyproject.toml`. The check fails on a listed file the baseline does not hold, on a
listed file with more lines over 100 columns than its baseline count, on a baseline entry for a
file no longer listed, and on a baseline whose
counts, with the card entries applied, sum to more than the committed baseline file's: a file split
into several takes its count with it, so the new files' counts sum to no more than the old one's.
"""

import json
import sys
import tomllib
from pathlib import Path

from baselines.entries import merged
from source_files import REPOSITORIES, absolute

BASELINE = Path(__file__).resolve().parent / "baselines" / "e501.json"
NAME = "e501"
COLUMNS = 100
RULE = "E501"
CONFIGS = {
    "substrate-ui": ("ruff.toml", ("lint", "per-file-ignores")),
    "substrate": ("pyproject.toml", ("tool", "ruff", "lint", "per-file-ignores")),
}
GLOB_CHARACTERS = "*?["


def per_file_ignores(name: str) -> dict[str, list[str]]:
    """The `per-file-ignores` table of a repository's ruff configuration."""
    filename, keys = CONFIGS[name]
    table = tomllib.loads((REPOSITORIES[name] / filename).read_text(encoding="utf-8"))
    for key in keys:
        table = table[key]
    return table


def exempted_files(name: str) -> list[str]:
    """The paths, prefixed by the repository name, whose `per-file-ignores` entry names E501."""
    root = REPOSITORIES[name]
    found = set()
    for pattern, rules in per_file_ignores(name).items():
        if RULE not in rules:
            continue
        if not any(character in pattern for character in GLOB_CHARACTERS):
            found.add(f"{name}/{pattern}")
            continue
        matches = [path for path in root.glob(pattern) if path.is_file()]
        names = [f"{name}/{path.relative_to(root).as_posix()}" for path in matches]
        found.update(names or [f"{name}/{pattern}"])
    return sorted(found)


def long_lines(path: str) -> int:
    """The lines of a file over 100 columns; 0 for a file that is not on disk."""
    file = absolute(Path(path))
    if not file.is_file():
        return 0
    text = file.read_text(encoding="utf-8", errors="replace")
    return sum(len(line) > COLUMNS for line in text.splitlines())


def current_counts() -> dict[str, int]:
    return {path: long_lines(path) for name in CONFIGS for path in exempted_files(name)}


def problems_for(
    current: dict[str, int], held: dict[str, int], shared: dict[str, int]
) -> list[str]:
    problems = []
    for path, count in sorted(current.items()):
        if path not in held:
            problems.append(f"{path}: exempted from {RULE} and not in the baseline")
        elif count > held[path]:
            problems.append(f"{path}: {count} lines over {COLUMNS} columns, baseline {held[path]}")
    for path in sorted(set(held) - set(current)):
        problems.append(f"{path}: in the baseline but no longer exempted; drop its entry")
    if sum(held.values()) > sum(shared.values()):
        problems.append(
            f"baseline entries raise the total from {sum(shared.values())} to {sum(held.values())}"
        )
    return problems


def main() -> int:
    shared = json.loads(BASELINE.read_text(encoding="utf-8")) if BASELINE.exists() else {}
    held = merged(NAME, shared)
    problems = problems_for(current_counts(), held, shared)
    for problem in problems:
        print(problem)
    if not problems:
        print(f"check_e501_list: {len(held)} exempted files held in the baseline")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
