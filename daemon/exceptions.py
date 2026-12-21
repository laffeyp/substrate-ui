# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The errors a request's body raises: it is too large, or its length is not a number."""

from __future__ import annotations


class BodyTooLargeError(ValueError):
    pass


class BadContentLengthError(ValueError):
    pass
