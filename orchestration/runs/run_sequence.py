# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A record as a sequence of runs: whether its last run has been finalised."""

from __future__ import annotations

from typing import Any

from substrate import RUN_FINALISED


def last_run_finalised(last_envelope: dict[str, Any] | None) -> bool:
    return last_envelope is not None and last_envelope.get("kind") == RUN_FINALISED
