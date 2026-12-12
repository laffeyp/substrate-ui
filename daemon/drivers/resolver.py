# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A session's responder: the MCP flags, the driver cache, and the model class."""

from __future__ import annotations

import json
from pathlib import Path
from typing import TYPE_CHECKING, Any

import msgspec
from substrate_boundary import (
    SUBSTRATE_MCP_SERVER,
    CommandLineResponder,
    DeterministicResponder,
    DriverParamKey,
    OllamaResponder,
    classify,
    ollama_base_url,
)

from daemon import paths
from daemon.drivers import cli_versions
from daemon.drivers.cli_adapters import KNOWN_CLI_ADAPTERS

if TYPE_CHECKING:
    from daemon.app_state import App


def _params_cache_key(params: dict[str, Any] | None) -> tuple[tuple[str, Any], ...]:
    """A hashable, order-independent cache key for a driver_params dict; None and {} agree.

    `script` is left out: it is the session's tool calls, not the responder's."""
    if not params:
        return ()
    return tuple(sorted((k, v) for k, v in params.items() if k != DriverParamKey.SCRIPT))


def _mcp_url(app: App, session_id: str) -> str:
    return f"{app.mcp_base}/api/session/{session_id}/mcp"


def _owned_workspace(workspace: str | None) -> bool:
    """Whether a workspace is a per-session sandbox, which only Substrate uses."""
    if not workspace:
        return False
    try:
        return Path(workspace).resolve().is_relative_to(paths.sessions_base().resolve())
    except OSError:
        return False


def mcp_flags(
    app: App, name: str, session_id: str | None, workspace: str | None = None
) -> list[str]:
    """The flags that hand a harness driver this daemon's MCP endpoint for one session.

    Empty when the driver's profile names no MCP style, there is no session, or the daemon has no
    TCP address. cursor-agent reads MCP servers only from `.cursor/mcp.json` in its own workspace,
    so it gets MCP only in a per-session sandbox, where `write_mcp_config` writes that file."""
    style = KNOWN_CLI_ADAPTERS.get(name, {}).get("mcp_style")
    if not style or not session_id or not app.mcp_base:
        return []
    url = _mcp_url(app, session_id)
    if style == "cursor-workspace-file":
        return ["--approve-mcps"] if _owned_workspace(workspace) else []
    if style == "claude-mcp-config":
        server = {"mcpServers": {SUBSTRATE_MCP_SERVER: {"type": "http", "url": url}}}
        return ["--mcp-config", json.dumps(server)]
    if style == "codex-config":
        return ["-c", f"mcp_servers.{SUBSTRATE_MCP_SERVER}.url={json.dumps(url)}"]
    raise ValueError(f"{name}: unknown mcp_style {style!r}")


def write_mcp_config(app: App, name: str, session_id: str, workspace: str) -> None:
    """cursor-agent's MCP config, in a per-session sandbox only (see `mcp_flags`)."""
    if KNOWN_CLI_ADAPTERS.get(name, {}).get("mcp_style") != "cursor-workspace-file":
        return
    if not app.mcp_base or not _owned_workspace(workspace):
        return
    config = Path(workspace) / ".cursor" / "mcp.json"
    config.parent.mkdir(parents=True, exist_ok=True)
    servers = {"mcpServers": {SUBSTRATE_MCP_SERVER: {"url": _mcp_url(app, session_id)}}}
    config.write_text(json.dumps(servers), encoding="utf-8")


def daemon_driver_resolver(
    app: App,
    name: str,
    params: dict[str, Any] | None = None,
    *,
    workspace: str | None = None,
    session_id: str | None = None,
) -> Any:
    """The responder for driver `name`, built once per cache key and cached.

    `deterministic` gives a seeded stub (never cached: its seed is state); a name in
    `KNOWN_CLI_ADAPTERS` gives a CommandLineResponder; anything else gives an OllamaResponder.
    `params` holds the per-session knobs: `think`, `max_tokens`, `timeout`, `num_ctx` (Ollama) and
    `driver_version` (CLI); the other branches ignore the rest. `workspace` is the CLI
    subprocess's working directory. `session_id` selects the MCP flags a CLI driver is given.
    """
    cli_workspace = workspace if name in KNOWN_CLI_ADAPTERS else None
    mcp_argv = mcp_flags(app, name, session_id, cli_workspace)
    # A responder carrying a session's MCP address belongs to that session alone.
    key = (name, _params_cache_key(params), cli_workspace, session_id if mcp_argv else None)
    cached = app.responder_cache.get(key)
    if cached is not None:
        return cached
    if name == "deterministic":
        return DeterministicResponder(seed=0)
    if name in KNOWN_CLI_ADAPTERS:
        # `driver_version` names a model version; the cache key folds params in, so two
        # versions of one CLI are two Responders.
        version = None
        if isinstance(params, dict):
            raw = params.get("driver_version")
            if isinstance(raw, str) and raw:
                version = raw
        cli_cmd = cli_versions.cli_command(app, name, version=version)
        if cli_cmd is None:
            raise ValueError(f"no command for CLI driver {name!r}")
        if isinstance(params, dict):
            effort = params.get(DriverParamKey.REASONING_EFFORT)
            if isinstance(effort, str):
                cli_cmd = cli_versions.effort_argv(name, effort, cli_cmd)
        # The name carries the version so errors name the exact model.
        display_name = f"{name}:{version}" if version else name
        profile = KNOWN_CLI_ADAPTERS[name]
        responder: Any = CommandLineResponder(
            cli_cmd + mcp_argv,
            name=display_name,
            cwd=cli_workspace,
            system_flag=profile.get("system_flag"),
            env=profile.get("env"),
            stream_format=profile.get("stream_format"),
            stream_flags=profile.get("stream_flags"),
        )
    else:
        p = params or {}
        # Ollama silently truncates a prompt that exceeds num_ctx (num_ctx=512 kept 258 tokens of
        # a ~2000-token prompt), so num_ctx defaults to the model's advertised context, capped at
        # 262144. A smaller num_ctx in params overrides it, for VRAM.
        probe = OllamaResponder(model=name)  # for the /api/show probe only
        try:
            advertised = probe.context_tokens()
        except Exception:  # noqa: BLE001 — /api/show unreachable → fall back
            advertised = 32768
        num_ctx_default = min(advertised, 262144)
        # Ollama returns 400 when think:true is sent to a non-thinking model, so the model's
        # /api/show capabilities decide the default.
        think_default = _model_supports_thinking(app, name)
        responder = OllamaResponder(
            model=name,
            # An explicit driver_params["think"] wins over the probe.
            think=bool(p.get("think", think_default)),
            max_tokens=int(p.get("max_tokens", 0)),
            num_ctx=int(p.get("num_ctx", num_ctx_default)),
            timeout=float(p["timeout"]) if p.get("timeout") is not None else None,
            reasoning_effort=p.get(DriverParamKey.REASONING_EFFORT),
        )
    app.responder_cache[key] = responder
    return responder


_MODEL_CLASS_CACHE: dict[str, str] = {}


def model_class(name: str) -> str:
    """The model class: harness_agent for a CLI adapter; for an Ollama model, small below 14B
    parameters, medium below 70B (from /api/show `details.parameter_size`), else large. Cached per
    model; an unreachable Ollama answers large for this call only."""
    if name in KNOWN_CLI_ADAPTERS:
        return classify(is_cli=True)
    if name == "deterministic":
        return ""
    if name in _MODEL_CLASS_CACHE:
        return _MODEL_CLASS_CACHE[name]
    import urllib.request as _u

    try:
        req = _u.Request(  # noqa: S310 - localhost
            f"{ollama_base_url()}/api/show",
            data=msgspec.json.encode({"name": name}),
            headers={"Content-Type": "application/json"},
        )
        with _u.urlopen(req, timeout=3) as r:  # noqa: S310
            info = msgspec.json.decode(r.read())
        size = (info.get("details") or {}).get("parameter_size")
    except Exception:  # noqa: BLE001 — Ollama unreachable: large, uncached
        return classify(is_cli=False)
    result = classify(is_cli=False, parameter_size=size)
    _MODEL_CLASS_CACHE[name] = result
    return result


def _model_supports_thinking(app: App, name: str) -> bool:
    """Whether Ollama's /api/show lists "thinking" among the model's capabilities. Cached per model
    for the process lifetime, since capabilities change only on a re-pull. A failed probe answers
    True, the default for the cloud reasoning models, for this call only and is not cached: while
    Ollama is unreachable the turn's chat call fails anyway, and the next turn probes again."""
    if name in app.model_thinking_cache:
        return app.model_thinking_cache[name]
    import urllib.request as _u

    try:
        req = _u.Request(  # noqa: S310 - localhost
            f"{ollama_base_url()}/api/show",
            data=msgspec.json.encode({"name": name}),
            headers={"Content-Type": "application/json"},
        )
        with _u.urlopen(req, timeout=3) as r:  # noqa: S310
            info = msgspec.json.decode(r.read())
        caps = info.get("capabilities") or []
        result = "thinking" in caps
    except Exception:  # noqa: BLE001 — Ollama unreachable: answer the default, cache nothing
        return True
    app.model_thinking_cache[name] = result
    return result


def _ollama_show(name: str) -> dict[str, Any] | None:
    import urllib.request as _u

    try:
        req = _u.Request(  # noqa: S310 - localhost
            f"{ollama_base_url()}/api/show",
            data=msgspec.json.encode({"name": name}),
            headers={"Content-Type": "application/json"},
        )
        with _u.urlopen(req, timeout=3) as r:  # noqa: S310
            return msgspec.json.decode(r.read())
    except Exception:  # noqa: BLE001 — Ollama unreachable: caller degrades to no levels
        return None


def _thinking_to_levels(thinking: Any) -> dict[str, Any]:
    values = thinking.get("values") if isinstance(thinking, dict) else None
    if not isinstance(values, list):
        return {"levels": [], "default": None, "can_disable": False}
    levels: list[str] = []
    can_disable = False
    for v in values:
        if v is False:
            can_disable = True
        elif v is True:
            levels.append("on")
        elif isinstance(v, str):
            levels.append(v)
    raw_default = thinking.get("default")
    default = (
        "on" if raw_default is True else (raw_default if isinstance(raw_default, str) else None)
    )
    return {"levels": levels, "default": default, "can_disable": can_disable}


def model_reasoning(app: App, name: str) -> dict[str, Any]:
    if name in KNOWN_CLI_ADAPTERS:
        levels = KNOWN_CLI_ADAPTERS[name].get("reasoning_levels") or []
        return {"levels": list(levels), "default": None, "can_disable": False}
    if name == "deterministic":
        return {"levels": [], "default": None, "can_disable": False}
    if name in app.model_reasoning_cache:
        return app.model_reasoning_cache[name]
    info = _ollama_show(name)
    if info is None:
        return {"levels": [], "default": None, "can_disable": False}
    result = _thinking_to_levels(info.get("thinking"))
    app.model_reasoning_cache[name] = result
    return result
