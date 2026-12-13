# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Damage a session's record by changing one byte in the middle line of its open segment."""

from __future__ import annotations

from pathlib import Path


def open_segment(record: str | Path) -> Path:
    return max(Path(record).glob("events-*.open.jsonl"), key=lambda path: path.stat().st_size)


def damage_middle_line(record: str | Path) -> tuple[Path, int]:
    hot = open_segment(record)
    lines = hot.read_bytes().split(b"\n")
    line = (len(lines) - 1) // 2
    damaged_line = bytearray(lines[line])
    damaged_line[len(damaged_line) // 2] ^= 1
    lines[line] = bytes(damaged_line)
    hot.write_bytes(b"\n".join(lines))
    return hot, line
