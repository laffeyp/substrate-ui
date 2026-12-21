# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The error of an application's manifest: which file it is, and what is wrong with it."""

from __future__ import annotations

from pathlib import Path


class ManifestError(Exception):
    def __init__(self, path: Path, cause: str) -> None:
        super().__init__(f"application manifest at {path}: {cause}")
        self.path = path
        self.cause = cause
