# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The refusals a one-shot application run raises, for a caller to map to its own answer."""

from __future__ import annotations


class UnknownApplication(Exception):
    pass


class SessionApplication(Exception):
    pass


class MissingInput(Exception):
    pass


class NoBuilder(Exception):
    pass


class BuilderFailed(Exception):
    pass


class UnknownRun(Exception):
    pass
