# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The Responder a session speaks to, built from a name and a person's settings, its model's context
window, read once, and how a driver's program is told of the session's tools."""

from __future__ import annotations

import functools
import json
from collections.abc import Callable, Mapping
from enum import StrEnum
from pathlib import Path
from typing import Any

from substrate_language_models.command_line.responder import CommandLineResponder
from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate_language_models.model_call import Responder
from substrate_language_models.model_capabilities import CommandMetadata
from substrate_language_models.ollama.connection import is_ollama_cloud_model
from substrate_language_models.ollama.responder import OllamaResponder

from topologies.session.model_drivers.cli_catalog import KNOWN_CLI_ADAPTERS
from topologies.session.model_drivers.cli_versions import CliVersions, VersionTree, effort_argv
from topologies.session.model_drivers.context_window import ContextWindow
from topologies.session.model_drivers.context_window import model_from_command
from topologies.session.model_drivers.context_window import read_context_window
from topologies.session.model_drivers.driver import Driver, McpStyle
from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.session_vocabulary.kinds import SUBSTRATE_MCP_SERVER


class DriverParamKey(StrEnum):
    THINK = "think"
    MAX_TOKENS = "max_tokens"
    CONTEXT_LENGTH = "num_ctx"
    TIMEOUT = "timeout"
    DRIVER_VERSION = "driver_version"
    CACHE_LAYOUT = "cache_layout"
    SCRIPT = "script"
    REASONING_EFFORT = "reasoning_effort"


type SettingsKey = tuple[tuple[str, Any], ...]


def _settings_key(settings: dict[str, Any]) -> SettingsKey:
    return tuple(
        sorted((key, value) for key, value in settings.items() if key != DriverParamKey.SCRIPT)
    )


def _claude_url_flags(url: str) -> list[str]:
    server = {"mcpServers": {SUBSTRATE_MCP_SERVER: {"type": "http", "url": url}}}
    return ["--mcp-config", json.dumps(server)]


def _codex_url_flags(url: str) -> list[str]:
    return ["-c", f"mcp_servers.{SUBSTRATE_MCP_SERVER}.url={json.dumps(url)}"]


_URL_FLAGS: dict[McpStyle, Callable[[str], list[str]]] = {
    McpStyle.CLAUDE_CONFIG: _claude_url_flags,
    McpStyle.CODEX_CONFIG: _codex_url_flags,
}


def window_under_settings(
    window: ContextWindow, settings: Mapping[str, Any] | None
) -> ContextWindow:
    given = settings or {}
    return window.lowered_to(
        given.get(DriverParamKey.CONTEXT_LENGTH), given.get(DriverParamKey.MAX_TOKENS)
    )


class Responders:
    def __init__(
        self, versions: CliVersions, probe: OllamaProbe, sessions_folder: Callable[[], Path]
    ) -> None:
        self._versions = versions
        self._probe = probe
        self._sessions_folder = sessions_folder
        self._built: dict[tuple[str, SettingsKey, str | None, str | None], Responder] = {}
        self._windows: dict[tuple[str, str | None], ContextWindow] = {}
        self.mcp_base: str | None = None

    def list_models(self, name: str) -> VersionTree:
        return self._versions.probe(name)

    def context_window_of(self, name: str, responder: Responder) -> ContextWindow:
        command = responder.command if isinstance(responder, CommandMetadata) else ()
        key = (name, model_from_command(command))
        if key not in self._windows:
            self._windows[key] = read_context_window(name, responder, list_models=self.list_models)
        return self._windows[key]

    def set_mcp_address(self, base: str | None) -> None:
        self.mcp_base = base

    def _mcp_url(self, session_id: str) -> str:
        return f"{self.mcp_base}/api/session/{session_id}/mcp"

    def _owned_workspace(self, workspace: str | None) -> bool:
        if not workspace:
            return False
        try:
            return Path(workspace).resolve().is_relative_to(self._sessions_folder().resolve())
        except OSError:
            return False

    def mcp_flags(
        self, name: str, session_id: str | None, workspace: str | None = None
    ) -> list[str]:
        driver = KNOWN_CLI_ADAPTERS.get(name)
        if driver is None or driver.mcp_style is None or not session_id or not self.mcp_base:
            return []
        if driver.mcp_style is McpStyle.CURSOR_WORKSPACE_FILE:
            return ["--approve-mcps"] if self._owned_workspace(workspace) else []
        return _URL_FLAGS[driver.mcp_style](self._mcp_url(session_id))

    def write_mcp_config(self, name: str, session_id: str, workspace: str) -> None:
        driver = KNOWN_CLI_ADAPTERS.get(name)
        if driver is None or driver.mcp_style is not McpStyle.CURSOR_WORKSPACE_FILE:
            return
        if not self.mcp_base or not self._owned_workspace(workspace):
            return
        config = Path(workspace) / ".cursor" / "mcp.json"
        config.parent.mkdir(parents=True, exist_ok=True)
        servers = {"mcpServers": {SUBSTRATE_MCP_SERVER: {"url": self._mcp_url(session_id)}}}
        config.write_text(json.dumps(servers), encoding="utf-8")

    def responder(
        self,
        name: str,
        params: dict[str, Any] | None = None,
        *,
        workspace: str | None = None,
        session_id: str | None = None,
    ) -> Responder:
        if name == "deterministic":
            return DeterministicResponder(seed=0)
        settings = params or {}
        driver = KNOWN_CLI_ADAPTERS.get(name)
        folder = workspace if driver is not None else None
        mcp_flags = self.mcp_flags(name, session_id, folder)
        key = (name, _settings_key(settings), folder, session_id if mcp_flags else None)
        if key not in self._built:
            self._built[key] = (
                self._ollama_responder(name, settings)
                if driver is None
                else self._driver_responder(driver, settings, folder, mcp_flags)
            )
        return self._built[key]

    def _driver_responder(
        self, driver: Driver, settings: dict[str, Any], folder: str | None, mcp_flags: list[str]
    ) -> Responder:
        asked = settings.get(DriverParamKey.DRIVER_VERSION)
        version = asked if isinstance(asked, str) and asked else None
        command = self._versions.command(driver.name, version=version)
        if command is None:
            raise ValueError(f"no command for CLI driver {driver.name!r}")
        effort = settings.get(DriverParamKey.REASONING_EFFORT)
        if isinstance(effort, str):
            command = effort_argv(driver.name, effort, command)
        return CommandLineResponder(
            [*command, *mcp_flags],
            name=f"{driver.name}:{version}" if version else driver.name,
            cwd=folder,
            system_flag=list(driver.system_flag) or None,
            env=driver.env,
            stream_format=driver.stream_format,
            stream_flags=list(driver.stream_flags),
        )

    def _ollama_responder(self, model: str, settings: dict[str, Any]) -> Responder:
        thinks = self._probe.supports_thinking(model)
        timeout = settings.get(DriverParamKey.TIMEOUT)
        build = functools.partial(
            OllamaResponder,
            model=model,
            think=bool(settings.get(DriverParamKey.THINK, thinks)),
            timeout=float(timeout) if timeout is not None else None,
            reasoning_effort=settings.get(DriverParamKey.REASONING_EFFORT),
        )
        window = window_under_settings(self.context_window_of(model, build()), settings)
        if not is_ollama_cloud_model(model):
            return build(num_ctx=window.context_window, num_predict=window.max_output_tokens)
        capped = settings.get(DriverParamKey.MAX_TOKENS)
        return build(num_predict=window.max_output_tokens if capped else None)
