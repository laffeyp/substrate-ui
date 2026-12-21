# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a file in any encoding is compared as the text the editor shows, with the ranges git
gives."""

from __future__ import annotations

import subprocess
from pathlib import Path
from typing import Any

import pytest

from backend.workspace.git import workspace_hunks
from support.git_commands import git

BLOB = bytes(range(256))


@pytest.fixture
def ws(tmp_path: Path) -> Path:
    root = tmp_path / "ws"
    root.mkdir()
    git(root, "init", "-q", "-b", "main")
    git(root, "config", "user.email", "t@example.invalid")
    git(root, "config", "user.name", "t")
    (root / "latin.txt").write_bytes("café\r\ncrème\r\n".encode("latin-1"))
    (root / "wide.txt").write_bytes(b"\xff\xfe" + "café\ncrème\n".encode("utf-16-le"))
    (root / "bom.txt").write_bytes(b"\xef\xbb\xbf" + "café\ncrème\n".encode())
    (root / "blob.bin").write_bytes(BLOB)
    (root / ".gitignore").write_text("skip.txt\n")
    git(root, "add", "-A")
    git(root, "commit", "-q", "-m", "base")
    return root


def _hunks(ws: Path, rel: str) -> list[tuple[int, int, int, int, list[str]]]:
    out = workspace_hunks(ws, rel)
    assert out["base"] == "head"
    return [
        (h["old_start"], h["old_count"], h["new_start"], h["new_count"], h["lines"])
        for h in out["hunks"]
    ]


def test_each_encoding_has_one_hunk_in_its_decoded_text(ws: Path) -> None:
    (ws / "latin.txt").write_bytes("cañe\r\ncrème\r\n".encode("latin-1"))
    (ws / "wide.txt").write_bytes(b"\xff\xfe" + "café\ncrèmeZ\n".encode("utf-16-le"))
    (ws / "bom.txt").write_bytes(b"\xef\xbb\xbf" + "caféZ\ncrème\n".encode())
    assert _hunks(ws, "latin.txt") == [(1, 1, 1, 1, ["-café", "+cañe"])]
    assert _hunks(ws, "wide.txt") == [(2, 1, 2, 1, ["-crème", "+crèmeZ"])]
    assert _hunks(ws, "bom.txt") == [(1, 1, 1, 1, ["-café", "+caféZ"])]


def test_a_file_that_is_not_text_compares_byte_for_character(ws: Path) -> None:
    assert _hunks(ws, "blob.bin") == []
    edited = bytearray(BLOB)
    edited[0x41] = 0x42
    (ws / "blob.bin").write_bytes(bytes(edited))
    old, new = BLOB[11:].decode("latin-1"), bytes(edited[11:]).decode("latin-1")
    assert "\r" in old
    assert _hunks(ws, "blob.bin") == [(2, 1, 2, 1, ["-" + old, "+" + new])]


def test_new_and_ignored_files(ws: Path) -> None:
    (ws / "fresh.txt").write_bytes("olé\n".encode("latin-1"))
    (ws / "skip.txt").write_bytes("olé\n".encode("latin-1"))
    assert _hunks(ws, "fresh.txt") == [(0, 0, 1, 1, ["+olé"])]
    assert _hunks(ws, "skip.txt") == []


def test_a_plain_utf8_file_is_diffed_as_before(ws: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    (ws / "plain.txt").write_text("a\nb\n")
    git(ws, "add", "plain.txt")
    git(ws, "commit", "-q", "-m", "plain")
    (ws / "plain.txt").write_text("a\nB\n")
    (ws / "latin.txt").write_bytes("cañe\r\ncrème\r\n".encode("latin-1"))
    run = subprocess.run
    commands: list[list[str]] = []

    def run_and_note(command: list[str], **settings: object) -> subprocess.CompletedProcess[Any]:
        commands.append(command)
        return run(command, **settings)

    monkeypatch.setattr(subprocess, "run", run_and_note)

    assert _hunks(ws, "plain.txt") == [(2, 1, 2, 1, ["-b", "+B"])]
    assert not any("--no-index" in command for command in commands), "git reads the file itself"
    assert _hunks(ws, "latin.txt") == [(1, 1, 1, 1, ["-café", "+cañe"])]
    assert any("--no-index" in command for command in commands), "git reads two decoded copies"
