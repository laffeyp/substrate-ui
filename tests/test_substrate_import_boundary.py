# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The modules at the root reach substrate through `substrate_boundary.py` alone, until
orchestration O-16 deletes it. import-linter cannot see a module that is in no package (grimp raises
NotATopLevelModule), so this scan covers those; the `public-names-only` contract in `.importlinter`
holds every package to substrate's public names."""

from __future__ import annotations

import ast
from pathlib import Path

BOUNDARY = "substrate_boundary.py"


def _imports_substrate(tree: ast.AST) -> bool:
    for node in ast.walk(tree):
        names: list[str] = []
        if isinstance(node, ast.ImportFrom) and node.module:
            names = [node.module]
        elif isinstance(node, ast.Import):
            names = [a.name for a in node.names]
        for name in names:
            if name == "substrate" or name.startswith("substrate."):
                return True
    return False


def test_only_substrate_boundary_imports_substrate() -> None:
    ui_root = Path(__file__).resolve().parent.parent
    sources = sorted(ui_root.glob("*.py"))
    assert sources, "no module at the root: the scan would check nothing"

    offenders = [
        p.relative_to(ui_root).as_posix()
        for p in sources
        if p.name != BOUNDARY and _imports_substrate(ast.parse(p.read_text(), filename=str(p)))
    ]
    assert not offenders, (
        "substrate must be imported only through substrate_boundary.py; "
        f"these files import it directly: {offenders}"
    )


def _imports_private_substrate(tree: ast.AST) -> list[str]:
    bad: list[str] = []
    for node in ast.walk(tree):
        names: list[str] = []
        if isinstance(node, ast.ImportFrom) and node.module:
            names = [node.module]
        elif isinstance(node, ast.Import):
            names = [a.name for a in node.names]
        for name in names:
            if not (name == "substrate" or name.startswith("substrate.")):
                continue
            parts = name.split(".")
            for seg in parts[1:]:
                if seg.startswith("_") and not (seg.startswith("__") and seg.endswith("__")):
                    bad.append(name)
                    break
    return bad


def test_substrate_boundary_does_not_reach_private_modules() -> None:
    ui_root = Path(__file__).resolve().parent.parent
    boundary = ui_root / BOUNDARY
    assert boundary.exists(), f"{BOUNDARY} missing"
    tree = ast.parse(boundary.read_text(), filename=str(boundary))
    private = _imports_private_substrate(tree)
    assert not private, (
        f"{BOUNDARY} must not import private substrate modules: {sorted(set(private))}"
    )
