# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""scripts/checks/check_server_refs.py: a comment that places a moved name in server.py fails."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

SERVER = "server" + ".py"
SCRIPT = Path(__file__).resolve().parent.parent / "scripts" / "checks" / "check_server_refs.py"


def build_tree(root: Path, comment: str) -> None:
    (root / "backend").mkdir()
    (root / "server.py").write_text(
        "class Handler:\n    def do_GET(self): ...\n\n\ndef main(): ...\n"
    )
    (root / "backend" / "exchange.py").write_text("class Exchange:\n    def _send(self): ...\n")
    (root / "notes.md").write_text(comment + "\n")
    subprocess.run(["git", "init", "-q", str(root)], check=True)
    subprocess.run(["git", "-C", str(root), "add", "-A"], check=True)


def run(root: Path) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(SCRIPT), str(root)], capture_output=True, text=True, check=False
    )


def test_a_name_server_py_defines_passes(tmp_path: Path) -> None:
    build_tree(tmp_path, f"see {SERVER} `main` and backend/exchange.py `_send`")
    result = run(tmp_path)
    assert result.returncode == 0
    assert result.stdout == ""


def test_a_moved_name_beside_server_py_fails(tmp_path: Path) -> None:
    build_tree(tmp_path, f"line one\nthe reply goes out through {SERVER} `_send`")
    result = run(tmp_path)
    assert result.returncode == 1
    assert result.stdout.strip() == "notes.md:2: _send"


def test_a_class_field_named_in_prose_beside_server_py_passes(tmp_path: Path) -> None:
    build_tree(tmp_path, f"A daemon, {SERVER}, runs sessions")
    (tmp_path / "backend" / "state.py").write_text("class State:\n    runs: int = 0\n")
    subprocess.run(["git", "-C", str(tmp_path), "add", "-A"], check=True)
    result = run(tmp_path)
    assert result.returncode == 0
    assert result.stdout == ""


def test_a_tree_whose_backend_is_gone_fails_by_its_name(tmp_path: Path) -> None:
    build_tree(tmp_path, "nothing beside it")
    subprocess.run(["git", "-C", str(tmp_path), "rm", "-rqf", "backend"], check=True)
    result = run(tmp_path)
    assert result.returncode == 1
    assert result.stderr.strip() == "check_server_refs: backend gives no Python file to read"
