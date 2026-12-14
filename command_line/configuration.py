# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The command line's configuration file, `config.toml` in the state folder, and its sections."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from command_line.console import console


def config_path_default() -> Path:
    from substrate.installation.home import substrate_home

    return substrate_home() / "config.toml"


def load_config(path: Path | None = None) -> dict[str, Any]:
    import tomllib

    p = path if path is not None else config_path_default()
    if not p.exists():
        return {}
    try:
        with p.open("rb") as fp:
            return tomllib.load(fp)
    except tomllib.TOMLDecodeError as exc:
        console.print(f"[config] {p}: {type(exc).__name__}: {exc}; using defaults")
        return {}


def defaults() -> dict[str, Any]:
    section = load_config().get("defaults", {})
    if not isinstance(section, dict):
        section = {}
    return {
        "driver": str(section.get("driver", "deterministic")),
        "role": str(section.get("role", "default")),
        "bundle": section.get("bundle") or None,
        "workspace": str(section.get("workspace", ".")),
        "isolate": bool(section.get("isolate", False)),
    }


def daemon_server_path() -> str | None:
    section = load_config().get("daemon", {})
    if not isinstance(section, dict):
        return None
    path = section.get("server_path")
    if not path or not isinstance(path, str):
        return None
    return path
