# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The error of a path that leaves the workspace it is named in."""

from __future__ import annotations


class WorkspaceEscapeError(ValueError):
    pass
