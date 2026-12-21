# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Builds a `SessionConfig` with the settings most tests share, so that a test names only what it
varies."""

from __future__ import annotations

from typing import Any

from topologies.session.configuration import SessionConfig

_COMMON: dict[str, Any] = {
    "driver_name": "deterministic",
    "driver_context_tokens": 4096,
    "seed": "",
}


def session_config(**overrides: object) -> SessionConfig:
    return SessionConfig(**{**_COMMON, **overrides})
