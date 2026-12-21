# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `builder` verb opens the studio page of the state folder, or says where to find it."""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from click.testing import CliRunner

from command_line.__main__ import main
from command_line.console import console


@pytest.fixture
def state_folder(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setenv("SUBSTRATE_HOME", str(tmp_path))
    console.width = 1000
    console.height = 40
    return tmp_path


@pytest.fixture
def opened(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    log = tmp_path / "opened.txt"
    programs = tmp_path / "programs"
    programs.mkdir()
    for name in ("open", "xdg-open"):
        program = programs / name
        program.write_text(f'#!/bin/sh\necho "$@" >> "{log}"\n', encoding="utf-8")
        program.chmod(0o755)
    monkeypatch.setenv("PATH", f"{programs}{os.pathsep}{os.environ['PATH']}")
    return log


def test_the_studio_page_of_the_state_folder_is_opened(state_folder: Path, opened: Path) -> None:
    studio = state_folder / "studio.html"
    studio.write_text("<html></html>", encoding="utf-8")

    result = CliRunner().invoke(main, ["builder"])

    assert (result.exit_code, result.output) == (0, f"[builder] opened {studio}\n")
    assert opened.read_text(encoding="utf-8") == f"{studio}\n"


@pytest.mark.parametrize(
    ("port", "advice"),
    [
        (
            "8123",
            "if the daemon is running, open http://127.0.0.1:8123/studio.html in your browser",
        ),
        ("none", "start the daemon and open /studio.html"),
    ],
    ids=["address", "no-number"],
)
def test_without_the_page_the_verb_says_where_to_find_it(
    state_folder: Path, opened: Path, monkeypatch: pytest.MonkeyPatch, port: str, advice: str
) -> None:
    monkeypatch.setenv("SUBSTRATE_DAEMON_HOST", "127.0.0.1")
    monkeypatch.setenv("SUBSTRATE_DAEMON_PORT", port)

    result = CliRunner().invoke(main, ["builder"])

    studio = state_folder / "studio.html"
    assert (result.exit_code, result.output) == (0, f"[builder] no {studio} on disk; {advice}\n")
    assert not opened.exists()
