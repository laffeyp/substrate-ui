# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The errors of a workspace's files: a search that cannot be read, and a save over a change."""

from __future__ import annotations


class SearchQueryError(ValueError):
    pass


class WorkspaceConflictError(ValueError):
    pass
