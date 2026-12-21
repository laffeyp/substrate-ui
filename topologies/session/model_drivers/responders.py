# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session's responder: which Responder a driver selects, its MCP flags and its MCP config
file, and the names of the driver settings a person may change."""

from __future__ import annotations

import json
from collections.abc import Callable
from enum import StrEnum
from pathlib import Path
from typing import Any

from substrate_language_models.command_line.responder import CommandLineResponder
from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate_language_models.ollama.responder import OllamaResponder

from topologies.session.model_drivers.cli_catalog import KNOWN_CLI_ADAPTERS
from topologies.session.model_drivers.cli_versions import CliVersions
from topologies.session.model_drivers.cli_versions import effort_argv
from topologies.session.model_drivers.driver import McpStyle
from topologies.session.model_drivers.context_window import DriverContextCache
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


def _params_cache_key(params: dict[str, Any] | None) -> tuple[tuple[str, Any], ...]:
    if not params:
        return ()
    return tuple(sorted((k, v) for k, v in params.items() if k != DriverParamKey.SCRIPT))


def _claude_url_flags(url: str) -> list[str]:
    server = {"mcpServers": {SUBSTRATE_MCP_SERVER: {"type": "http", "url": url}}}
    return ["--mcp-config", json.dumps(server)]


def _codex_url_flags(url: str) -> list[str]:
    return ["-c", f"mcp_servers.{SUBSTRATE_MCP_SERVER}.url={json.dumps(url)}"]


_URL_FLAGS: dict[McpStyle, Callable[[str], list[str]]] = {
    McpStyle.CLAUDE_CONFIG: _claude_url_flags,
    McpStyle.CODEX_CONFIG: _codex_url_flags,
}


class Responders:
    def __init__(
        self, versions: CliVersions, probe: OllamaProbe, sessions_folder: Callable[[], Path]
    ) -> None:
        self._versions = versions
        self._probe = probe
        self._sessions_folder = sessions_folder
        self._cache: dict[tuple[str, tuple[tuple[str, Any], ...], str | None, str | None], Any] = {}
        self.mcp_base: str | None = None
        self.context_cache = DriverContextCache()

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
    ) -> Any:
        cli_workspace = workspace if name in KNOWN_CLI_ADAPTERS else None
        mcp_argv = self.mcp_flags(name, session_id, cli_workspace)
        key = (name, _params_cache_key(params), cli_workspace, session_id if mcp_argv else None)
        cached = self._cache.get(key)
        if cached is not None:
            return cached
        if name == "deterministic":
            return DeterministicResponder(seed=0)
        if name in KNOWN_CLI_ADAPTERS:
            version = None
            if isinstance(params, dict):
                raw = params.get("driver_version")
                if isinstance(raw, str) and raw:
                    version = raw
            cli_cmd = self._versions.command(name, version=version)
            if cli_cmd is None:
                raise ValueError(f"no command for CLI driver {name!r}")
            if isinstance(params, dict):
                effort = params.get(DriverParamKey.REASONING_EFFORT)
                if isinstance(effort, str):
                    cli_cmd = effort_argv(name, effort, cli_cmd)
            display_name = f"{name}:{version}" if version else name
            driver = KNOWN_CLI_ADAPTERS[name]
            responder: Any = CommandLineResponder(
                cli_cmd + mcp_argv,
                name=display_name,
                cwd=cli_workspace,
                system_flag=list(driver.system_flag) or None,
                env=driver.env,
                stream_format=driver.stream_format,
                stream_flags=list(driver.stream_flags),
            )
        else:
            p = params or {}
            advertising = OllamaResponder(model=name)
            try:
                advertised = advertising.context_tokens()
            except Exception:  # noqa: BLE001 — introspection unreachable → fall back
                advertised = 32768
            num_ctx_default = min(advertised, 262144)
            think_default = self._probe.supports_thinking(name)
            responder = OllamaResponder(
                model=name,
                think=bool(p.get("think", think_default)),
                max_tokens=int(p.get("max_tokens", 0)),
                num_ctx=int(p.get("num_ctx", num_ctx_default)),
                timeout=float(p["timeout"]) if p.get("timeout") is not None else None,
                reasoning_effort=p.get(DriverParamKey.REASONING_EFFORT),
            )
        self._cache[key] = responder
        return responder
