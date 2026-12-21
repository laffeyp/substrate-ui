# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Each module and name a shell script imports from substrate exists, so a move cannot break
packaging unseen: no test run builds the packaged app."""

from __future__ import annotations

import importlib
import re
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
AUDIT = SCRIPTS / "release" / "sync_kernel" / "runtime_audit.py"
FROM_IMPORT = re.compile(r"from (substrate[\w.]*) import (\w+(?:, \w+)*)")
PLAIN_IMPORT = re.compile(r"\bimport (?:\w+, )*(substrate[\w.]*)")


def _names_in_scripts() -> list[tuple[str, str, str | None]]:
    found: list[tuple[str, str, str | None]] = []
    for script in [*sorted(SCRIPTS.glob("*/*.sh")), AUDIT]:
        text = script.read_text(encoding="utf-8")
        for module, names in FROM_IMPORT.findall(text):
            found += [(script.name, module, name) for name in names.split(", ")]
        found += [(script.name, module, None) for module in PLAIN_IMPORT.findall(text)]
    return found


def test_every_substrate_name_a_shell_script_imports_exists() -> None:
    names = _names_in_scripts()
    assert names
    missing = []
    for script, module, name in names:
        try:
            loaded = importlib.import_module(module)
        except ModuleNotFoundError as error:
            missing.append(f"{script}: {error}")
            continue
        if name is not None and not hasattr(loaded, name):
            missing.append(f"{script}: {module} has no {name}")
    assert missing == []
