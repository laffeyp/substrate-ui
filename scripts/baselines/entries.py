# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A card's baseline changes, read from `entries/<card>.json` and applied over the shared files."""

import json
from pathlib import Path

from source_files import absolute

ENTRIES = Path(__file__).resolve().parent / "entries"


def entry_files() -> list[Path]:
    """Every entry file, in file-name order."""
    return sorted(ENTRIES.glob("*.json"))


def load_entries() -> list[dict]:
    return [json.loads(path.read_text(encoding="utf-8")) for path in entry_files()]


def apply_counts(shared: dict[str, int], changes: dict[str, int | None]) -> dict[str, int]:
    """The counts with each changed path set to its new count, or dropped when the change is
    null."""
    result = dict(shared)
    for path, count in changes.items():
        if count is None:
            result.pop(path, None)
        else:
            result[path] = count
    return result


def apply_products(shared: list[str], changes: dict[str, list[str]]) -> list[str]:
    """The product list with the entry's `remove` paths dropped and its `add` paths included."""
    removed = set(changes.get("remove", []))
    return sorted((set(shared) - removed) | set(changes.get("add", [])))


def merged(name: str, shared: dict[str, int]) -> dict[str, int]:
    """The shared baseline `name` with every entry's changes to it applied, in file-name order."""
    result = dict(shared)
    for entry in load_entries():
        result = apply_counts(result, entry.get(name, {}))
    return result


def entries_without_files(held: dict[str, int]) -> list[str]:
    """One problem per held path with no file: its allowance would pass to any new file there."""
    gone = [path for path in sorted(held) if not absolute(Path(path)).is_file()]
    return [f"{path}: in the baseline but the file is gone; drop its entry" for path in gone]
