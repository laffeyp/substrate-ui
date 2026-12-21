# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the files the server writes on the way to a save are in no listing, watch or search,
and that every other name is."""

from __future__ import annotations

import os
from pathlib import Path

import pytest
import server
from support.file_routes import Daemon, open_session
from support.serving import serving
from support.watch_stream import open_watch, read_changes, read_ready

from backend.workspace.listing import WRITE_TEMP_PREFIX, workspace_files, workspace_list

KEPT = [".keep", "sub/.keep"]


@pytest.fixture
def root(tmp_path: Path) -> Path:
    root = tmp_path / "ws"
    (root / "sub").mkdir(parents=True)
    for folder in (root, root / "sub"):
        (folder / f"{WRITE_TEMP_PREFIX}x1").write_bytes(b"in flight")
        (folder / ".keep").write_text("kept\n")
    return root


def test_the_listings_skip_a_write_temp_file(root: Path) -> None:
    assert [entry["name"] for entry in workspace_list(root, "")["entries"]] == ["sub", ".keep"]
    assert [entry["name"] for entry in workspace_list(root, "sub")["entries"]] == [".keep"]
    assert workspace_files(root) == (KEPT, False)


def test_the_watch_skips_a_write_temp_file(app: server.App, root: Path) -> None:
    with serving(app) as base:
        session_id = open_session(base, root, make_repository=False)
        with open_watch(base, session_id) as answer:
            assert read_ready(answer) == {"files": 2, "truncated": False}
            for path in [*KEPT, f"{WRITE_TEMP_PREFIX}x1"]:
                (root / path).unlink()
            events = read_changes(answer, lambda seen: len(seen) == 2)
    assert sorted(change["path"] for event in events for change in event) == KEPT


def test_the_write_names_its_temp_file_with_the_prefix(
    daemon: Daemon, monkeypatch: pytest.MonkeyPatch
) -> None:
    replace = os.replace
    replaced: dict[Path, Path] = {}

    def replace_and_note(source: str | Path, target: str | Path) -> None:
        replaced[Path(target)] = Path(source)
        replace(source, target)

    monkeypatch.setattr(os, "replace", replace_and_note)
    status, answer = daemon.put("file?path=README.md", {"text": "changed\n"})

    assert status == 200, answer
    readme = daemon.ws.resolve() / "README.md"
    assert replaced[readme].parent == readme.parent
    assert replaced[readme].name.startswith(WRITE_TEMP_PREFIX)
    assert WRITE_TEMP_PREFIX == ".substrate-write-"
