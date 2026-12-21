# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The command line's configuration file, `config.toml` in the state folder, and its sections."""

from __future__ import annotations

import tomllib
from pathlib import Path
from typing import Any

from msgspec import Struct

from command_line.console import console
from substrate import substrate_home


class Defaults(Struct, frozen=True):
    driver: str
    workspace: str


def config_path_default() -> Path:
    return substrate_home() / "config.toml"


def load_config() -> dict[str, Any]:
    path = config_path_default()
    if not path.exists():
        return {}
    with path.open("rb") as file:
        try:
            return tomllib.load(file)
        except tomllib.TOMLDecodeError as error:
            console.print(f"[config] {path}: {type(error).__name__}: {error}; using defaults")
            return {}


def _section(name: str) -> dict[str, Any]:
    section = load_config().get(name, {})
    return section if isinstance(section, dict) else {}


def defaults() -> Defaults:
    section = _section("defaults")
    return Defaults(
        driver=str(section.get("driver", "deterministic")),
        workspace=str(section.get("workspace", ".")),
    )


def daemon_server_path() -> str | None:
    path = _section("daemon").get("server_path")
    return path if isinstance(path, str) and path else None
