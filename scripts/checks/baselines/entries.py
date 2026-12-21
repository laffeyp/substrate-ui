# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The baselines of the checks: each shared file, with the changes of `entries/<card>.json` applied
over it, and the rule that holds a file to its count."""

import json
from collections.abc import Mapping
from pathlib import Path

from source_files import absolute

ENTRIES = Path(__file__).resolve().parent / "entries"


def entry_files() -> list[Path]:
    return sorted(ENTRIES.glob("*.json"))


def load_entries() -> list[dict]:
    return [json.loads(path.read_text(encoding="utf-8")) for path in entry_files()]


def read_counts(path: Path) -> dict[str, int]:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


def read_products(path: Path) -> list[str]:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else []


def write_baseline(path: Path, held: dict[str, int] | list[str]) -> None:
    path.write_text(json.dumps(held, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def apply_changes[Value](
    shared: Mapping[str, Value], changes: Mapping[str, Value | None]
) -> dict[str, Value]:
    changed = {**shared, **changes}
    return {key: value for key, value in changed.items() if value is not None}


def apply_products(shared: list[str], changes: dict[str, list[str]]) -> list[str]:
    removed = set(changes.get("remove", []))
    return sorted((set(shared) - removed) | set(changes.get("add", [])))


def merged[Value](name: str, shared: Mapping[str, Value]) -> dict[str, Value]:
    result = dict(shared)
    for entry in load_entries():
        result = apply_changes(result, entry.get(name, {}))
    return result


def merged_keyed[Value](
    name: str, shared: Mapping[tuple[str, ...], Value], parts: int
) -> dict[tuple[str, ...], Value]:
    flat = merged(name, {"::".join(key): value for key, value in shared.items()})
    return {tuple(key.split("::", parts - 1)): value for key, value in flat.items()}


def entries_without_files(held: dict[str, int]) -> list[str]:
    gone = [path for path in sorted(held) if not absolute(Path(path)).is_file()]
    return [f"{path}: in the baseline but the file is gone; drop its entry" for path in gone]


def files_over_baseline(
    held: dict[str, int], found: dict[str, list[tuple[int, str]]], what: str
) -> list[str]:
    problems = []
    for path, findings in sorted(found.items()):
        allowed = held.get(path, 0)
        if len(findings) > allowed:
            problems.append(f"{path}: {len(findings)} {what}, baseline {allowed}")
            problems.extend(f"  {path}:{line} {text}" for line, text in findings)
    return problems
