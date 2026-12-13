# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""An attachment sent as its reference line is named by its kind and reason, in the order sent;
one that went inline is not named."""

from __future__ import annotations

import os
from pathlib import Path

import pytest

from orchestration.inputs.attachments import resolve_attachments


def _references(workspace: Path, items: list[dict[str, object]]) -> tuple[str, ...]:
    return resolve_attachments(items, workspace, workspace / "record")[1]


def _file(name: str) -> dict[str, object]:
    return {"kind": "file", "label": name, "ref": name}


def test_an_attachment_that_went_inline_is_not_named(tmp_path: Path) -> None:
    (tmp_path / "small.txt").write_text("small\n")
    assert _references(tmp_path, [_file("small.txt")]) == ()


def test_a_binary_file_and_a_missing_one_are_named_by_their_reasons(tmp_path: Path) -> None:
    (tmp_path / "data.bin").write_bytes(b"ab\x00cd" * 10)
    assert _references(tmp_path, [_file("data.bin"), _file("absent.txt")]) == (
        "file:binary",
        "file:missing",
    )


def test_a_file_past_the_room_left_in_the_message_is_named(tmp_path: Path) -> None:
    names = [f"part{i}.txt" for i in range(5)]
    for name in names:
        (tmp_path / name).write_text("x" * (60 * 1024))
    assert _references(tmp_path, [_file(name) for name in names]) == ("file:over_message_limit",)


def test_a_listing_past_the_room_is_named(tmp_path: Path) -> None:
    (tmp_path / "lib").mkdir()
    listing = "x" * (256 * 1024 + 1)
    assert _references(
        tmp_path, [{"kind": "folder", "label": "lib/", "ref": "lib", "text": listing}]
    ) == ("folder:over_message_limit",)


def test_a_file_the_server_cannot_read_is_named(tmp_path: Path) -> None:
    if os.geteuid() == 0:
        pytest.skip("root reads every file")
    locked = tmp_path / "locked.txt"
    locked.write_text("text\n")
    locked.chmod(0)
    try:
        assert _references(tmp_path, [_file("locked.txt")]) == ("file:unreadable",)
    finally:
        locked.chmod(0o600)
