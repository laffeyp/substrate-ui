# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The context window of a session's model, read from its provider when the session opens, and the
most tokens the model writes in one reply.

Codex and Grok Build give the window in their list of models, Claude prints it for `/context` and
Ollama reports it from `/api/show`. `[driver.<name>].context_tokens` in `~/.substrate/config.toml`
replaces it where smaller. A window that cannot be read is a `ContextWindowError` saying why."""

from __future__ import annotations

import re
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

from topologies.session.exceptions import ContextWindowError
from topologies.session.exceptions import ProgramError
from topologies.session.model_drivers.cli_catalog import KNOWN_CLI_ADAPTERS
from topologies.session.model_drivers.cli_versions import VersionTree, program_answer
from topologies.session.model_drivers.driver import Driver, ModelPin


class ContextSource(StrEnum):
    LISTED = "listed"
    REPORTED = "reported"
    USER_SETTING = "user_setting"
    FIXED = "fixed"


_DETERMINISTIC_CONTEXT_WINDOW: Final[int] = 4096
_MAX_OUTPUT_TOKENS: Final[int] = 128_000
_PRINTED_WINDOW: Final = re.compile(r"\*\*Tokens:\*\* \S+ / ([0-9.]+)([km])")
_UNITS: Final[dict[str, int]] = {"k": 1_000, "m": 1_000_000}


class ContextWindow:
    def __init__(
        self,
        context_window: int,
        context_window_source: ContextSource,
        max_output_tokens: int | None = None,
    ) -> None:
        self.context_window = context_window
        self.context_window_source = context_window_source
        self.max_output_tokens = (
            min(_MAX_OUTPUT_TOKENS, context_window // 2)
            if max_output_tokens is None
            else max_output_tokens
        )

    def lowered_to(
        self, context_window: int | None, max_output_tokens: int | None
    ) -> ContextWindow:
        window, source = self.context_window, self.context_window_source
        if context_window and context_window < window:
            window, source = context_window, ContextSource.USER_SETTING
        limit = ContextWindow(window, source).max_output_tokens
        return ContextWindow(window, source, min(limit, max_output_tokens or limit))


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


def _tokens_in(value: object) -> int | None:
    return value if isinstance(value, int) and value > 0 else None


def _configured_window(driver_name: str, config_path: Path) -> int | None:
    drivers = _toml_of(config_path).get("driver")
    settings = drivers.get(driver_name) if isinstance(drivers, dict) else None
    return _tokens_in(settings.get("context_tokens")) if isinstance(settings, dict) else None


def _reported_window(responder: ModelIntrospection) -> ContextWindow:
    try:
        window = responder.context_tokens()
    except (ContextLengthUnknownError, IntrospectionUnavailableError) as error:
        raise ContextWindowError(f"/api/show for {responder.model}: {error}") from error
    return ContextWindow(window, ContextSource.REPORTED)


def _printed_window(driver: Driver, pin: ModelPin | None) -> ContextWindow:
    command = [*driver.command, *driver.isolation_flags, *(pin.flag if pin is not None else ())]
    try:
        answer = program_answer(command, driver.window_input)
    except ProgramError as error:
        raise ContextWindowError(str(error)) from error
    printed = _PRINTED_WINDOW.search(answer)
    if printed is None:
        raise ContextWindowError(
            f"{' '.join(command)}: {driver.window_input.decode()} printed no context window"
        )
    number, unit = printed.groups()
    return ContextWindow(round(float(number) * _UNITS[unit]), ContextSource.REPORTED)


def _listed_window(driver: Driver, listed: VersionTree, model: str | None) -> ContextWindow:
    window = listed.window_of(model)
    if window is None:
        raise ContextWindowError(
            listed.unread
            or f"{' '.join(driver.list_command)} gives no context window for "
            f"{model or listed.default_family}"
        )
    return ContextWindow(window, ContextSource.LISTED)


def _provider_window(
    driver_name: str, responder: Responder, list_models: Callable[[str], VersionTree]
) -> ContextWindow:
    if isinstance(responder, ModelIntrospection):
        return _reported_window(responder)
    driver = KNOWN_CLI_ADAPTERS.get(driver_name, Driver(name=driver_name))
    command = responder.command if isinstance(responder, CommandMetadata) else ()
    model = model_from_command(command)
    listed = list_models(driver_name)
    if driver.window_input:
        return _printed_window(driver, listed.pin(model))
    return _listed_window(driver, listed, model)


def read_context_window(
    driver_name: str,
    responder: Responder,
    *,
    list_models: Callable[[str], VersionTree],
    config_path: Path | None = None,
) -> ContextWindow:
    if isinstance(responder, DeterministicResponder):
        return ContextWindow(_DETERMINISTIC_CONTEXT_WINDOW, ContextSource.FIXED)
    provided = _provider_window(driver_name, responder, list_models)
    configured = _configured_window(driver_name, config_path or substrate_home() / "config.toml")
    return provided.lowered_to(configured, None)
