# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Helpers the modules of an update share."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from .commands import Commands
from .exceptions import UpdateError


def require(condition: object, message: str) -> None:
    if not condition:
        raise UpdateError(message)


def read_json(path: Path) -> dict[str, Any]:
    return json.loads(path.read_bytes())


def head_of(commands: Commands, repository: Path) -> str:
    return commands.output_of("git", "-C", repository, "rev-parse", "HEAD").stdout.strip()
