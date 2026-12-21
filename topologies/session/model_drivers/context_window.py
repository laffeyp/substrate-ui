# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The context window of a session's model, and the source that gave it.

A deterministic Responder has a fixed window, and a Responder that can be asked is asked. For any
other, the first of these that knows answers, when the session opens:

1. The program's own settings: Codex's `model_context_window` in `$CODEX_HOME/config.toml`.
2. The maker's documentation: the table below, by the model's id. Where a page states a most input
   below the window, the table holds the input, because the budget is for the prompt.
3. Substrate's settings: `[driver.<name>].context_tokens` in `~/.substrate/config.toml`.
4. The default, 100,000.

A program that reports its window on a call is believed from then on: the model step records it on
`ModelReply.usage.context_window`, and later steps budget on it.
"""

from __future__ import annotations

import os
import time
import tomllib
from collections.abc import Sequence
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


class ContextSource(StrEnum):
    LIVE = "live"
    CLI_SETTINGS = "cli_settings"
    DOCUMENTED = "documented"
    CONFIG = "config"
    DEFAULT = "default"
    PROBED = "probed"
    FIXED = "fixed"


_ANTHROPIC = "https://platform.claude.com/docs/en/build-with-claude/context-windows (2026-10-11)"
_OPENAI = "https://developers.openai.com/api/docs/models/{id} (2026-10-11)"

_ONE_MILLION = 1_000_000
_TWO_HUNDRED_K = 200_000

_CLAUDE_1M = (
    "claude-fable-5-1",
    "claude-fable-5",
    "claude-opus-5-5",
    "claude-opus-5",
    "claude-opus-4-8",
    "claude-opus-4-7",
    "claude-opus-4-6",
    "claude-sonnet-5-5",
    "claude-sonnet-5",
    "claude-sonnet-4-6",
    "claude-haiku-5-5",
)
_CLAUDE_200K = (
    "claude-opus-4-5",
    "claude-opus-4-1",
    "claude-opus-4",
    "claude-3-opus",
    "claude-sonnet-4-5",
    "claude-sonnet-4",
    "claude-3-7-sonnet",
    "claude-3-5-sonnet",
    "claude-3-sonnet",
    "claude-haiku-4-5",
    "claude-3-5-haiku",
    "claude-3-haiku",
)
_OPENAI_INPUT = {
    "gpt-6-astra": 922_000,
    "gpt-6-sol": 922_000,
    "gpt-6.1-sol": 922_000,
    "gpt-6-luna": 922_000,
    "gpt-5.6-sol": 922_000,
    "gpt-5.6-terra": 922_000,
    "gpt-5.6-luna": 922_000,
    "gpt-5.5": 1_050_000,
    "gpt-5.4": 1_050_000,
    "gpt-5": 272_000,
}

DOCUMENTED_CONTEXT_WINDOWS: Final[dict[str, tuple[int, str]]] = {
    **{m: (_ONE_MILLION, _ANTHROPIC) for m in _CLAUDE_1M},
    **{m: (_TWO_HUNDRED_K, _ANTHROPIC) for m in _CLAUDE_200K},
    **{m: (n, _OPENAI.format(id=m)) for m, n in _OPENAI_INPUT.items()},
}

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
    config_path: Path,
    codex_home: Path | None = None,
) -> tuple[int, ContextSource]:
    own_settings = _codex_settings(codex_home) if driver_name == "codex" else {}
    own_tokens = _tokens_in(own_settings.get("model_context_window"))
    if own_tokens is not None:
        return own_tokens, ContextSource.CLI_SETTINGS
    named = model_from_command(command)
    model = named if named is not None else own_settings.get("model")
    if isinstance(model, str) and model in DOCUMENTED_CONTEXT_WINDOWS:
        return DOCUMENTED_CONTEXT_WINDOWS[model][0], ContextSource.DOCUMENTED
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
    return resolve_cli_context(driver_name, command or (), config_path=config)
