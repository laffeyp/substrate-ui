# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A guidance bundle of a person's own, written into the state folder of a test."""

from __future__ import annotations

from pathlib import Path


def write_bundle(home: Path, name: str, per_turn: str, methodology: str) -> None:
    folder = home / "bundles" / name
    folder.mkdir(parents=True)
    (folder / "bundle.toml").write_text(f'[bundle]\nname = "{name}"\n', encoding="utf-8")
    (folder / "per-turn.md").write_text(per_turn, encoding="utf-8")
    (folder / "methodology.md").write_text(methodology, encoding="utf-8")
