# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What a run record is: its record root, who started it, whether a person may write to it, and the
link to the session that started it."""

from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path


class Starter(StrEnum):
    PERSON = "person"
    PARENT = "parent"


@dataclass(frozen=True, slots=True)
class ParentLink:
    session_id: str


@dataclass(frozen=True, slots=True)
class RunRecord:
    record_root: Path
    starter: Starter
    writable: bool
    parent: ParentLink | None
