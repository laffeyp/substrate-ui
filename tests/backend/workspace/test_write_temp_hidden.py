# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the files the server writes on the way to a save are in no listing, watch or search,
and that every other name is."""

from __future__ import annotations

from pathlib import Path

from backend.workspace import routes_read, routes_write
from backend.workspace.listing import workspace_files, workspace_list
from backend.workspace.listing import WRITE_TEMP_PREFIX

TEMP = WRITE_TEMP_PREFIX + "x1"


def test_the_listings_skip_a_write_temp_file(tmp_path: Path) -> None:
    root = tmp_path / "ws"
    (root / "sub").mkdir(parents=True)
    for folder in (root, root / "sub"):
        (folder / TEMP).write_bytes(b"in flight")
        (folder / ".keep").write_text("kept\n")
    names = [e["name"] for e in workspace_list(root, "")["entries"]]  # type: ignore[index]
    assert names == ["sub", ".keep"]
    sub = [e["name"] for e in workspace_list(root, "sub")["entries"]]  # type: ignore[index]
    assert sub == [".keep"]
    snapshot, cut = routes_read._workspace_snapshot(root)
    assert (sorted(snapshot), cut) == ([".keep", "sub/.keep"], False)
    files, cut = workspace_files(root)
    assert (files, cut) == ([".keep", "sub/.keep"], False)


def test_the_write_names_its_temp_file_with_the_prefix() -> None:
    assert WRITE_TEMP_PREFIX == ".substrate-write-"
    assert "prefix=WRITE_TEMP_PREFIX" in Path(routes_write.__file__).read_text()
