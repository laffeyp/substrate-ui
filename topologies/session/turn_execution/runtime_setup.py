# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The Runtime of a session's turn, and how long one of its Predicates may take."""

from __future__ import annotations

from pathlib import Path

from substrate import Runtime


SESSION_PREDICATE_BUDGET_US = 50_000


def create_runtime(record_root: Path | str) -> Runtime:
    return Runtime(record_root, persistent=True, budget_us=SESSION_PREDICATE_BUDGET_US)
