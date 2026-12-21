# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Lists where a search found something, each place as `path:line`."""

from __future__ import annotations

from backend.workspace.search import SearchAnswer


def found_places(answer: SearchAnswer) -> list[str]:
    return [f"{file['path']}:{line['line']}" for file in answer["files"] for line in file["lines"]]
