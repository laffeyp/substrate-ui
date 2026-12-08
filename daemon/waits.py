# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Waiting on a descriptor: whether it is readable within a timeout."""

from __future__ import annotations

import selectors
from typing import Any


def _readable_within(fileobj: Any, timeout: float) -> bool:
    """Whether `fileobj` (a descriptor or an object with `fileno()`) is readable, or hung up,
    within `timeout` seconds. `selectors.DefaultSelector` is `kqueue` on macOS and `epoll` on
    Linux, neither bound by `FD_SETSIZE`; `select.select` raises `ValueError` for a descriptor
    numbered 1024 or more. A selector lives for one call, so no descriptor outlives it."""
    with selectors.DefaultSelector() as selector:
        selector.register(fileobj, selectors.EVENT_READ)
        return bool(selector.select(timeout))
