# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The daemon's config, and the words its session routes answer an ended or deleted session with."""

from __future__ import annotations

import tomllib
from pathlib import Path

from substrate import describe_error, substrate_home

SESSION_DELETED = "session_deleted"
SESSION_ENDED_MID_TURN = "session_ended_mid_turn"
FRESH_SESSION_NEVER_OPENED = "fresh_session_never_opened"

_DEFAULT_TURN_QUEUE_CAP = 4


def _session_section(path: Path) -> dict[str, object]:
    if not path.exists():
        return {}
    try:
        with path.open("rb") as file:
            section = tomllib.load(file).get("session")
    except (OSError, tomllib.TOMLDecodeError) as exc:
        print(f"daemon config at {path}: {describe_error(exc)}; using defaults", flush=True)
        return {}
    return section if isinstance(section, dict) else {}


def load_daemon_config(config_path: Path | None = None) -> dict[str, int]:
    path = config_path if config_path is not None else substrate_home() / "config.toml"
    cap = _session_section(path).get("turn_queue_cap")
    if isinstance(cap, int) and cap >= 1:
        return {"turn_queue_cap": cap}
    return {"turn_queue_cap": _DEFAULT_TURN_QUEUE_CAP}
