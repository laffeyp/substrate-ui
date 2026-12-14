# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Each name that Python written inside a TypeScript file of `harness/` imports from the program
exists: a gate that runs such a snippet does not first meet a renamed module."""

from __future__ import annotations

import importlib
import re
from pathlib import Path

import pytest

HARNESS = Path(__file__).resolve().parent.parent / "harness"
IMPORT = re.compile(
    r"from ((?:daemon|topologies|launch|command_line|substrate_boundary)[\w.]*) import ([\w, ]+)"
)


def embedded_imports() -> list[tuple[str, str]]:
    found: set[tuple[str, str]] = set()
    for path in HARNESS.rglob("*.ts"):
        for module, names in IMPORT.findall(path.read_text(encoding="utf-8")):
            for name in names.split(","):
                found.add((module, name.strip().split(" as ")[0].strip()))
    return sorted(found)


def test_the_harness_embeds_some_python_imports() -> None:
    assert embedded_imports()


@pytest.mark.parametrize(("module", "name"), embedded_imports())
def test_an_embedded_import_resolves(module: str, name: str) -> None:
    loaded = importlib.import_module(module)
    assert hasattr(loaded, name) or importlib.util.find_spec(f"{module}.{name}") is not None
