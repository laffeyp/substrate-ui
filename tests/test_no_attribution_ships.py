# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that no text the app ships holds an e-mail address or credits a model."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from support.text import ATTRIBUTION

pytestmark = pytest.mark.timeout(30)

ROOT = Path(__file__).resolve().parents[1]
KERNEL = ROOT.parent / "substrate" / "src" / "substrate"
_EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")

_SCANNED = {
    KERNEL: 60,
    ROOT / "topologies": 100,
    ROOT / "backend": 25,
    ROOT / "command_line": 8,
    ROOT / "src" / "main": 20,
    ROOT / "src" / "preload": 1,
    ROOT / "src" / "window_host": 1,
    ROOT / "src" / "service_host": 1,
    ROOT / "src" / "shared": 1,
    ROOT / "src" / "renderer": 150,
}
_SUFFIXES = {".py", ".md", ".toml", ".ts", ".tsx"}


def _files_under(folder: Path) -> list[Path]:
    return [
        path
        for path in folder.rglob("*")
        if path.is_file()
        and path.suffix in _SUFFIXES
        and not {"records", "dist", "node_modules", "__pycache__"} & set(path.parts)
    ]


def _sources() -> list[Path]:
    return [path for folder in _SCANNED for path in _files_under(folder)] + [ROOT / "server.py"]


@pytest.mark.parametrize("folder", _SCANNED, ids=lambda folder: folder.name)
def test_the_attribution_scan_reads_every_folder_that_ships(folder: Path) -> None:
    assert len(_files_under(folder)) >= _SCANNED[folder]


_BAN = "# No model attribution in git"


def _without_the_ban(text: str) -> str:
    start = text.find(_BAN)
    if start == -1:
        return text
    end = text.find("\n# ", start + len(_BAN))
    return text[:start] + (text[end:] if end != -1 else "")


def test_no_email_or_attribution_in_substrate_code_or_texts() -> None:
    hits = []
    for path in _sources():
        text = _without_the_ban(path.read_text(encoding="utf-8", errors="replace"))
        for pattern in (_EMAIL, ATTRIBUTION):
            for m in pattern.finditer(text):
                hits.append(f"{path.relative_to(ROOT.parent)}: {m.group(0)}")
    assert hits == []
