# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The context window of a session's model, and the source that gave it.

A deterministic Responder has a fixed window, and a Responder that can be asked is asked. For any
other, the first of these that knows answers, when the session opens:

1. The program's own settings: Codex's `model_context_window` in `$CODEX_HOME/config.toml`.
2. The program's list of its models: the window it gives the model the command names, or its
   default model.
3. Substrate's settings: `[driver.<name>].context_tokens` in `~/.substrate/config.toml`.
4. The default, 100,000.

A program that reports its window on a call is believed from then on: the model step records it on
`ModelReply.usage.context_window`, and later steps budget on it.
"""

from __future__ import annotations

import os
import time
import tomllib
from collections.abc import Callable, Sequence
from enum import StrEnum
from pathlib import Path
from typing import Final

from substrate import substrate_home
from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate_language_models.exceptions import (
    ContextLengthUnknownError,
    IntrospectionUnavailableError,
)
from substrate_language_models.model_call import Responder
from substrate_language_models.model_capabilities import CommandMetadata, ModelIntrospection

from topologies.session.model_drivers.cli_versions import VersionTree


class ContextSource(StrEnum):
    LIVE = "live"
    CLI_SETTINGS = "cli_settings"
    LISTED = "listed"
    CONFIG = "config"
    DEFAULT = "default"
    PROBED = "probed"
    FIXED = "fixed"


DEFAULT_CLI_CONTEXT_TOKENS: Final[int] = 100_000

_CONTEXT_CACHE_TTL_SECONDS = 60.0
_DETERMINISTIC_CONTEXT_TOKENS = 4096


def model_from_command(command: Sequence[str]) -> str | None:
    args = list(command)
    for i, arg in enumerate(args):
        if arg in ("--model", "-m") and i + 1 < len(args):
            return args[i + 1]
        if arg.startswith("--model="):
            return arg.split("=", 1)[1]
    return None


def _toml_of(path: Path) -> dict[str, object]:
    try:
        return tomllib.loads(path.read_text(encoding="utf-8"))
    except (OSError, tomllib.TOMLDecodeError):
        return {}


def _codex_settings(codex_home: Path | None) -> dict[str, object]:
    home = codex_home or Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex")
    return _toml_of(home / "config.toml")


def _tokens_in(value: object) -> int | None:
    return value if isinstance(value, int) and value > 0 else None


def _configured_tokens(driver_name: str, config_path: Path) -> int | None:
    drivers = _toml_of(config_path).get("driver")
    settings = drivers.get(driver_name) if isinstance(drivers, dict) else None
    return _tokens_in(settings.get("context_tokens")) if isinstance(settings, dict) else None


def resolve_cli_context(
    driver_name: str,
    command: Sequence[str],
    *,
    windows: VersionTree,
    config_path: Path,
    codex_home: Path | None = None,
) -> tuple[int, ContextSource]:
    own_settings = _codex_settings(codex_home) if driver_name == "codex" else {}
    own_tokens = _tokens_in(own_settings.get("model_context_window"))
    if own_tokens is not None:
        return own_tokens, ContextSource.CLI_SETTINGS
    named = model_from_command(command)
    model = named if named is not None else own_settings.get("model")
    listed = windows.window_of(model if isinstance(model, str) else None)
    if listed is not None:
        return listed, ContextSource.LISTED
    configured = _configured_tokens(driver_name, config_path)
    if configured is not None:
        return configured, ContextSource.CONFIG
    return DEFAULT_CLI_CONTEXT_TOKENS, ContextSource.DEFAULT


class DriverContextCache:
    def __init__(self) -> None:
        self._entries: dict[tuple[str, str], tuple[float, int]] = {}

    def get(self, key: tuple[str, str], clock: float) -> int | None:
        cached = self._entries.get(key)
        if cached is None:
            return None
        expires_at, value = cached
        return value if clock < expires_at else None

    def put(self, key: tuple[str, str], clock: float, value: int) -> None:
        self._entries[key] = (clock + _CONTEXT_CACHE_TTL_SECONDS, value)


def _probed_tokens(
    responder: ModelIntrospection, key: tuple[str, str], cache: DriverContextCache, clock: float
) -> int | None:
    kept = cache.get(key, clock)
    if kept is not None:
        return kept
    try:
        tokens = int(responder.context_tokens())
    except (ContextLengthUnknownError, IntrospectionUnavailableError):
        return None
    cache.put(key, clock, tokens)
    return tokens


def resolve_driver_context(
    driver_name: str,
    responder: Responder,
    *,
    list_models: Callable[[str], VersionTree],
    config_path: Path | None = None,
    now: float | None = None,
    cache: DriverContextCache,
) -> tuple[int, ContextSource]:
    if isinstance(responder, DeterministicResponder):
        return _DETERMINISTIC_CONTEXT_TOKENS, ContextSource.FIXED
    if isinstance(responder, ModelIntrospection):
        key = (type(responder).__name__, responder.model or driver_name)
        clock = now if now is not None else time.monotonic()
        tokens = _probed_tokens(responder, key, cache, clock)
        if tokens is not None:
            return tokens, ContextSource.PROBED
    command = responder.command if isinstance(responder, CommandMetadata) else ()
    config = config_path or substrate_home() / "config.toml"
    return resolve_cli_context(
        driver_name, command or (), windows=list_models(driver_name), config_path=config
    )
