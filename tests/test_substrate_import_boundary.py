# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The modules at the root import substrate by its public names. import-linter cannot see a module
that is in no package, so this reads those modules, and holds them to what the contract
`public-names-only` of `.importlinter` forbids the packages."""

from __future__ import annotations

import ast
import configparser
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
MODULES = sorted(ROOT.glob("*.py"))


def imported_modules(path: Path) -> set[str]:
    imported: set[str] = set()
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        if isinstance(node, ast.ImportFrom) and node.module:
            imported.add(node.module)
        elif isinstance(node, ast.Import):
            imported.update(alias.name for alias in node.names)
    return imported


def closed_modules() -> list[str]:
    contracts = configparser.ConfigParser()
    contracts.read(ROOT / ".importlinter", encoding="utf-8")
    return contracts["importlinter:contract:public-names-only"]["forbidden_modules"].split()


def is_closed(module: str) -> bool:
    if any(module == closed or module.startswith(f"{closed}.") for closed in closed_modules()):
        return True
    package, *inside = module.split(".")
    return package.startswith("substrate") and any(part.startswith("_") for part in inside)


def test_the_root_holds_modules_that_import_substrate() -> None:
    assert any("substrate" in imported_modules(path) for path in MODULES)


@pytest.mark.parametrize("path", MODULES, ids=lambda path: path.name)
def test_a_module_at_the_root_imports_public_names_alone(path: Path) -> None:
    assert [module for module in sorted(imported_modules(path)) if is_closed(module)] == []
