# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Fail when a Python module imports another module's private name and the baseline lacks it."""

import ast
import json
import sys
from pathlib import Path

from baselines.entries import entries_without_files, merged
from source_files import absolute, source_files

BASELINE = Path(__file__).resolve().parent / "baselines" / "private_imports.json"
NAME = "private_imports"


def private(name: str) -> bool:
    return name.startswith("_") and not name.startswith("__")


def dotted(node: ast.expr) -> str | None:
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        base = dotted(node.value)
        return None if base is None else f"{base}.{node.attr}"
    return None


def imported_modules(tree: ast.AST) -> set[str]:
    modules: set[str] = set()
    for node in ast.walk(tree):
        if not isinstance(node, ast.Import):
            continue
        for alias in node.names:
            if alias.asname:
                modules.add(alias.asname)
            else:
                parts = alias.name.split(".")
                modules.update(".".join(parts[:end]) for end in range(1, len(parts) + 1))
    return modules


def findings(path: Path) -> list[tuple[int, str]]:
    try:
        tree = ast.parse(absolute(path).read_text(encoding="utf-8", errors="replace"))
    except SyntaxError:
        return []
    modules = imported_modules(tree)
    found: list[tuple[int, str]] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom):
            source = "." * node.level + (node.module or "")
            found.extend(
                (node.lineno, f"from {source} import {alias.name}")
                for alias in node.names
                if private(alias.name)
            )
        elif isinstance(node, ast.Attribute) and private(node.attr):
            base = dotted(node.value)
            if base in modules:
                found.append((node.lineno, f"{base}.{node.attr}"))
    return sorted(found)


def main(arguments: list[str]) -> int:
    current = {path.as_posix(): findings(path) for path in source_files() if path.suffix == ".py"}
    counts = {path: len(found) for path, found in current.items() if found}
    if "--update" in arguments:
        BASELINE.write_text(json.dumps(counts, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    shared = json.loads(BASELINE.read_text(encoding="utf-8")) if BASELINE.exists() else {}
    held = merged(NAME, shared)
    problems = entries_without_files(held)
    for path, count in sorted(counts.items()):
        if count > held.get(path, 0):
            problems.append(f"{path}: {count} private imports, baseline {held.get(path, 0)}")
            problems.extend(f"  {path}:{line} {text}" for line, text in current[path])
    for problem in problems:
        print(problem)
    if not problems:
        print(f"check_private_imports: {sum(held.values())} findings in {len(held)} files held")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
