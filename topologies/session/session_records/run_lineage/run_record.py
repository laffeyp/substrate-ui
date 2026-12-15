# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What a run record is: its record root and the link to the session that started it."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True, slots=True)
class ParentLink:
    session_id: str


@dataclass(frozen=True, slots=True)
class RunRecord:
    record_root: Path
    parent: ParentLink | None
