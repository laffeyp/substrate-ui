# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Damage a session's record by changing one byte in the middle line of its open segment."""
from __future__ import annotations


""" 
NOTE: What is the proper organization of tests in a Python project like this? This cannot be it. This is flat and insane. 
Normally I see test files normally mirroring the actual file structure of the repo, right? The test folder mirrors the structure of the other one except it's for tests, right? How are we supposed to do this in Python, the correct way?
"""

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
