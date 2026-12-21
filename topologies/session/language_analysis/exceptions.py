# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The errors of a language view: its request is gone, the daemon is stopping, or its child died."""

from __future__ import annotations


class ChildAbandonedError(Exception):
    pass


class ChildrenStoppedError(Exception):
    pass


class ChildDiedError(Exception):
    pass
