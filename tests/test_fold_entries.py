# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""scripts/checks/fold_entries.py: each list a card's entry changes reaches its shared file, on
fixtures in tmp_path, and the entry is deleted."""

from __future__ import annotations

import json
from pathlib import Path

import check_complexity
import check_dead_code
import fold_entries
import pytest
from baselines import entries


def write(path: Path, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data), encoding="utf-8")


def test_a_fold_moves_every_list_into_its_shared_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    complexity = tmp_path / "complexity.json"
    dead_code = tmp_path / "dead_code.json"
    monkeypatch.setattr(entries, "ENTRIES", tmp_path / "entries")
    monkeypatch.setattr(fold_entries, "BASELINES", tmp_path)
    monkeypatch.setattr(fold_entries, "PRODUCT_LIST", tmp_path / "products.json")
    monkeypatch.setattr(check_complexity, "BASELINE", complexity)
    monkeypatch.setattr(check_dead_code, "BASELINE", dead_code)
    write(tmp_path / "names.json", {"old.py": 3})
    write(tmp_path / "products.json", ["a.ts"])
    write(
        complexity,
        {"limit": 10, "functions": [{"path": "old.py", "function": "big", "complexity": 12}]},
    )
    write(dead_code, {"findings": [{"file": "old.py", "kind": "unused variable", "symbol": "x"}]})
    write(
        tmp_path / "entries" / "card.json",
        {
            "names": {"old.py": None, "new.py": 2},
            "complexity": {"old.py::big": None, "new.py::big": 11},
            "dead_code": {"old.py::unused variable::x": None, "new.py::unused variable::x": "why"},
        },
    )
    assert fold_entries.main() == 0
    assert json.loads((tmp_path / "names.json").read_text()) == {"new.py": 2}
    assert json.loads(complexity.read_text())["functions"] == [
        {"path": "new.py", "function": "big", "complexity": 11}
    ]
    assert json.loads(dead_code.read_text())["findings"] == [
        {"file": "new.py", "kind": "unused variable", "symbol": "x", "note": "why"}
    ]
    assert json.loads((tmp_path / "products.json").read_text()) == ["a.ts"]
    assert entries.entry_files() == []
