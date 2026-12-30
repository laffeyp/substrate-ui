# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the context window of a command-line driver is read from the user's `config.toml`,
with a default when it names none."""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path


from substrate_language_models.command_line.responder import CommandLineResponder
from topologies.session.model_drivers.context_window import (
    DEFAULT_CLI_CONTEXT_TOKENS as _CLI_CONTEXT_DEFAULT_TOKENS,
)
from topologies.session.model_drivers.cli_versions import VersionTree
from topologies.session.model_drivers.context_window import DriverContextCache
from topologies.session.model_drivers.context_window import resolve_driver_context

ListModels = Callable[[str], VersionTree]


def _write_config(path: Path, body: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(body, encoding="utf-8")


def test_claude_cli_reads_configured_context_tokens(
    tmp_path: Path,
    cache: DriverContextCache,
    no_model_list: ListModels,
) -> None:
    config = tmp_path / "config.toml"
    _write_config(config, "[driver.claude]\ncontext_tokens = 200000\n")
    r = CommandLineResponder(["claude", "-p"], name="claude")
    assert (
        resolve_driver_context(
            "claude", r, config_path=config, cache=cache, list_models=no_model_list
        )[0]
        == 200_000
    )


def test_gemini_cli_reads_configured_context_tokens(
    tmp_path: Path,
    cache: DriverContextCache,
    no_model_list: ListModels,
) -> None:
    config = tmp_path / "config.toml"
    _write_config(config, "[driver.gemini]\ncontext_tokens = 1000000\n")
    r = CommandLineResponder(["gemini", "-p"], name="gemini")
    assert (
        resolve_driver_context(
            "gemini", r, config_path=config, cache=cache, list_models=no_model_list
        )[0]
        == 1_000_000
    )


def test_missing_driver_entry_falls_back_to_default(
    tmp_path: Path,
    cache: DriverContextCache,
    no_model_list: ListModels,
) -> None:
    config = tmp_path / "config.toml"
    _write_config(config, "[driver.codex]\ncontext_tokens = 128000\n")
    r = CommandLineResponder(["claude", "-p"], name="claude")
    assert (
        resolve_driver_context(
            "claude", r, config_path=config, cache=cache, list_models=no_model_list
        )[0]
        == _CLI_CONTEXT_DEFAULT_TOKENS
    )


def test_missing_config_file_falls_back_to_default(
    tmp_path: Path,
    cache: DriverContextCache,
    no_model_list: ListModels,
) -> None:
    r = CommandLineResponder(["claude", "-p"], name="claude")
    assert (
        resolve_driver_context(
            "claude", r, config_path=tmp_path / "nope.toml", cache=cache, list_models=no_model_list
        )[0]
        == _CLI_CONTEXT_DEFAULT_TOKENS
    )


def test_malformed_toml_falls_back_to_default(
    tmp_path: Path, cache: DriverContextCache, no_model_list: ListModels
) -> None:
    config = tmp_path / "config.toml"
    _write_config(config, "this is not valid toml [[[\n")
    r = CommandLineResponder(["claude", "-p"], name="claude")
    assert (
        resolve_driver_context(
            "claude", r, config_path=config, cache=cache, list_models=no_model_list
        )[0]
        == _CLI_CONTEXT_DEFAULT_TOKENS
    )


def test_non_positive_context_tokens_falls_back_to_default(
    tmp_path: Path,
    cache: DriverContextCache,
    no_model_list: ListModels,
) -> None:
    config = tmp_path / "config.toml"
    _write_config(config, "[driver.claude]\ncontext_tokens = 0\n")
    r = CommandLineResponder(["claude", "-p"], name="claude")
    assert (
        resolve_driver_context(
            "claude", r, config_path=config, cache=cache, list_models=no_model_list
        )[0]
        == _CLI_CONTEXT_DEFAULT_TOKENS
    )
