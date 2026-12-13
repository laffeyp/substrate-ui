# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A CLI driver's context window, resolved in order (session vocabulary § S.9).

1. **Live.** The harness reports it on a call (Claude Code's `modelUsage.contextWindow`); the
   model step records it on `ModelReply.usage.context_window`, and later steps budget on it.
2. **The CLI's own settings.** Codex's `model_context_window` in `$CODEX_HOME/config.toml`.
3. **Documented.** The model's input limit from its maker's documentation, below, keyed by the id
   the session passes with `--model` or `-m` (or Codex's configured `model`).
4. **Substrate's config.** `[driver.<name>].context_tokens` in `~/.substrate/config.toml`.
5. **Default.** 100,000.

Steps 2 to 5 run at session open; `SessionStarted.driver_context_source` names the one that
answered. Where a page states a maximum input below the context window, the input limit is used:
the budget is for the prompt.

`resolve_driver_context` picks the window for a driver's Responder: a deterministic one is fixed, a
Responder that can introspect is asked (the answer kept 60 s in a `DriverContextCache`), anything
else takes steps 2 to 5.
"""

from __future__ import annotations

import os
import time
import tomllib
from collections.abc import Sequence
from pathlib import Path
from typing import Final

from substrate.agents.deterministic_responder import DeterministicResponder
from substrate.agents.model_call import Responder
from substrate.agents.model_capabilities import (
    CommandMetadata,
    ContextLengthUnknown,
    IntrospectionUnavailable,
    ModelIntrospection,
)

CONTEXT_SOURCE_LIVE: Final[str] = "live"
CONTEXT_SOURCE_CLI_SETTINGS: Final[str] = "cli_settings"
CONTEXT_SOURCE_DOCUMENTED: Final[str] = "documented"
CONTEXT_SOURCE_CONFIG: Final[str] = "config"
CONTEXT_SOURCE_DEFAULT: Final[str] = "default"
CONTEXT_SOURCE_PROBED: Final[str] = "probed"
CONTEXT_SOURCE_FIXED: Final[str] = "fixed"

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


def _codex_settings(codex_home: Path | None = None) -> dict[str, object]:
    home = codex_home or Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex")
    path = home / "config.toml"
    try:
        return tomllib.loads(path.read_text(encoding="utf-8"))
    except (OSError, tomllib.TOMLDecodeError):
        return {}


def _substrate_config(driver_name: str, config_path: Path) -> int | None:
    try:
        data = tomllib.loads(config_path.read_text(encoding="utf-8"))
    except (OSError, tomllib.TOMLDecodeError):
        return None
    table = data.get("driver", {})
    entry = table.get(driver_name, {}) if isinstance(table, dict) else {}
    value = entry.get("context_tokens") if isinstance(entry, dict) else None
    return value if isinstance(value, int) and value > 0 else None


def resolve_cli_context(
    driver_name: str,
    command: Sequence[str],
    *,
    config_path: Path,
    codex_home: Path | None = None,
) -> tuple[int, str]:
    model = model_from_command(command)
    if driver_name == "codex":
        settings = _codex_settings(codex_home)
        window = settings.get("model_context_window")
        if isinstance(window, int) and window > 0:
            return window, CONTEXT_SOURCE_CLI_SETTINGS
        configured = settings.get("model")
        if model is None and isinstance(configured, str):
            model = configured
    if model is not None and model in DOCUMENTED_CONTEXT_WINDOWS:
        return DOCUMENTED_CONTEXT_WINDOWS[model][0], CONTEXT_SOURCE_DOCUMENTED
    configured_tokens = _substrate_config(driver_name, config_path)
    if configured_tokens is not None:
        return configured_tokens, CONTEXT_SOURCE_CONFIG
    return DEFAULT_CLI_CONTEXT_TOKENS, CONTEXT_SOURCE_DEFAULT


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


def resolve_driver_context(
    driver_name: str,
    responder: Responder,
    *,
    config_path: Path | None = None,
    now: float | None = None,
    cache: DriverContextCache,
) -> tuple[int, str]:
    from substrate import substrate_home

    config = config_path or (substrate_home() / "config.toml")
    command = tuple(
        str(a) for a in (responder.command if isinstance(responder, CommandMetadata) else ()) or ()
    )
    responder_class = type(responder).__name__
    if isinstance(responder, DeterministicResponder):
        return _DETERMINISTIC_CONTEXT_TOKENS, CONTEXT_SOURCE_FIXED
    if isinstance(responder, ModelIntrospection):
        model_tag = responder.model or driver_name
        cache_key = (responder_class, model_tag)
        clock = now if now is not None else time.monotonic()
        cached = cache.get(cache_key, clock)
        if cached is not None:
            return cached, CONTEXT_SOURCE_PROBED
        try:
            value = int(responder.context_tokens())
        except (ContextLengthUnknown, IntrospectionUnavailable):
            return resolve_cli_context(driver_name, command, config_path=config)
        cache.put(cache_key, clock, value)
        return value, CONTEXT_SOURCE_PROBED
    return resolve_cli_context(driver_name, command, config_path=config)


def resolve_driver_context_tokens(
    driver_name: str,
    responder: Responder,
    *,
    config_path: Path | None = None,
    now: float | None = None,
    cache: DriverContextCache,
) -> int:
    return resolve_driver_context(
        driver_name, responder, config_path=config_path, now=now, cache=cache
    )[0]
