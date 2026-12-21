# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The daemon's config, and the words its session routes answer an ended or deleted session with."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from substrate import describe_error, substrate_home

SESSION_DELETED = "session_deleted"
SESSION_ENDED_MID_TURN = "session_ended_mid_turn"
FRESH_SESSION_NEVER_OPENED = "fresh_session_never_opened"


def load_daemon_config(config_path: Path | None = None) -> dict[str, Any]:
    import tomllib

    path = config_path if config_path is not None else substrate_home() / "config.toml"
    defaults: dict[str, Any] = {"turn_queue_cap": 4}
    if not path.exists():
        return defaults
    try:
        with path.open("rb") as fp:
            data = tomllib.load(fp)
    except (OSError, tomllib.TOMLDecodeError) as exc:
        print(f"daemon config at {path}: {describe_error(exc)}; using defaults", flush=True)
        return defaults
    section = data.get("session")
    session_section = section if isinstance(section, dict) else {}
    cap = session_section.get("turn_queue_cap", defaults["turn_queue_cap"])
    if isinstance(cap, int) and cap >= 1:
        defaults["turn_queue_cap"] = cap
    return defaults
