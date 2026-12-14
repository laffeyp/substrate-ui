# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Waiting on a descriptor: whether it is readable within a timeout."""

from __future__ import annotations

import selectors
from typing import Any


def readable_within(fileobj: Any, timeout: float) -> bool:
    with selectors.DefaultSelector() as selector:
        selector.register(fileobj, selectors.EVENT_READ)
        return bool(selector.select(timeout))
