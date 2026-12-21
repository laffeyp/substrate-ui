# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The recorded replies that two studies of language measure."""

from __future__ import annotations

import json
from pathlib import Path

REPLIES = (
    Path(__file__).resolve().parents[2]
    / "tests/fixtures/language/replies/length_drift_2026-10-12_k299"
)
REPLY_FILES = ("glm-5.2_cloud.jsonl", "kimi-k2.7-code_cloud.jsonl")
REPLIES_OF_A_MODEL = 300


def replies_by_model() -> list[list[str]]:
    return [_replies_in(REPLIES / name) for name in REPLY_FILES]


def _replies_in(path: Path) -> list[str]:
    lines = path.read_text(encoding="utf-8").splitlines()
    if len(lines) != REPLIES_OF_A_MODEL:
        raise AssertionError(
            f"expected {REPLIES_OF_A_MODEL} replies in {path.name}, found {len(lines)}"
        )
    return [json.loads(line)["text"] for line in lines]
