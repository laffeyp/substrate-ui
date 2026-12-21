# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a search and a replace read the editor's unsaved text in place of the file on
disk."""

from __future__ import annotations

import hashlib
from pathlib import Path

from backend.workspace.search import body_buffers, workspace_replace, workspace_search


def rows(out: dict[str, object]) -> list[str]:
    return [f"{f['path']}:{ln['line']}" for f in out["files"] for ln in f["lines"]]  # type: ignore[index, union-attr]


def test_a_buffer_is_searched_in_place_of_the_disk(tmp_path: Path) -> None:
    (tmp_path / "a.ts").write_text("total\n")
    (tmp_path / "b.ts").write_text("nothing\n")
    out = workspace_search(
        tmp_path,
        "total",
        regex=False,
        case=True,
        buffers={"a.ts": "x\nx\n", "b.ts": "one\ntotal here\n"},
    )
    assert rows(out) == ["b.ts:2"]
    assert out["buffers"] == 2


def test_a_buffer_outside_the_walk_is_not_searched(tmp_path: Path) -> None:
    (tmp_path / "a.ts").write_text("total\n")
    (tmp_path / ".gitignore").write_text("gen.ts\n")
    (tmp_path / "gen.ts").write_text("x\n")
    out = workspace_search(tmp_path, "total", regex=False, case=True, buffers={"gen.ts": "total\n"})
    assert rows(out) == ["a.ts:1"] and out["buffers"] == 0


def test_a_replace_works_from_the_buffer(tmp_path: Path) -> None:
    (tmp_path / "a.ts").write_text("total\n")
    (tmp_path / "b.ts").write_text("total\n")
    out = workspace_replace(
        tmp_path, "total", "sum", regex=False, case=True, buffers={"a.ts": "total total\n"}
    )
    by = {f["path"]: f for f in out["files"]}  # type: ignore[union-attr, index]
    assert (
        by["a.ts"]["text"] == "sum sum\n"
        and by["a.ts"]["before"] == "total total\n"
        and by["a.ts"]["buffer"] is True
    )
    assert by["a.ts"]["sha256"] == hashlib.sha256(b"total\n").hexdigest()
    assert by["b.ts"]["before"] == "total\n" and by["b.ts"]["buffer"] is False
    assert out["replaced"] == 3


def test_a_bodys_buffers_are_strings_by_path() -> None:
    assert body_buffers({"buffers": {"a.ts": "x", "b.ts": 3}}) == {"a.ts": "x"}
    assert body_buffers({"buffers": "no"}) == {} and body_buffers({}) == {}
