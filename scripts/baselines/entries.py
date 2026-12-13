# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A card's baseline changes, read from `entries/<card>.json` and applied over the shared files."""

import json
from pathlib import Path

from source_files import absolute

ENTRIES = Path(__file__).resolve().parent / "entries"


def entry_files() -> list[Path]:
    return sorted(ENTRIES.glob("*.json"))


def load_entries() -> list[dict]:
    return [json.loads(path.read_text(encoding="utf-8")) for path in entry_files()]


def apply_counts(shared: dict[str, int], changes: dict[str, int | None]) -> dict[str, int]:
    result = dict(shared)
    for path, count in changes.items():
        if count is None:
            result.pop(path, None)
        else:
            result[path] = count
    return result


def apply_products(shared: list[str], changes: dict[str, list[str]]) -> list[str]:
    removed = set(changes.get("remove", []))
    return sorted((set(shared) - removed) | set(changes.get("add", [])))


def merged(name: str, shared: dict[str, int]) -> dict[str, int]:
    result = dict(shared)
    for entry in load_entries():
        result = apply_counts(result, entry.get(name, {}))
    return result


def merged_keyed(
    name: str, shared: dict[tuple[str, ...], int | str], parts: int
) -> dict[tuple[str, ...], int | str]:
    flat: dict = {"::".join(key): value for key, value in shared.items()}
    for entry in load_entries():
        flat = apply_counts(flat, entry.get(name, {}))
    return {tuple(key.split("::", parts - 1)): value for key, value in flat.items()}


def entries_without_files(held: dict[str, int]) -> list[str]:
    gone = [path for path in sorted(held) if not absolute(Path(path)).is_file()]
    return [f"{path}: in the baseline but the file is gone; drop its entry" for path in gone]
