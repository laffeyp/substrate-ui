# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The model roster: the Ollama tags and installed CLI drivers the terminal can pick."""

from __future__ import annotations

import os
from typing import TYPE_CHECKING, Any

import msgspec
from substrate_boundary import ollama_base_url

from daemon.drivers import cli_versions, resolver
from daemon.drivers.cli_adapters import KNOWN_CLI_ADAPTERS

if TYPE_CHECKING:
    from daemon.app_state import App


def agent_models(app: App) -> dict[str, object]:
    """The drivers the terminal can pick, probed live: Ollama tags from
    `<ollama_base_url()>/api/tags`, CLI adapters from `shutil.which(cmd[0])` over every entry in
    KNOWN_CLI_ADAPTERS. With nothing installed the CLI and Ollama sections are empty and
    `deterministic` stays under testing. The default is a verified-agentic Ollama cloud tag if
    one is present, else the first installed CLI, else the first Ollama tag, else deterministic."""
    import shutil
    import urllib.request as _u

    ollama: list[str] = []
    try:
        with _u.urlopen(f"{ollama_base_url()}/api/tags", timeout=2) as r:  # noqa: S310 - Ollama
            tags = msgspec.json.decode(r.read())
        ollama = sorted(str(m.get("name", "")) for m in tags.get("models", []) if m.get("name"))
    except Exception:  # noqa: BLE001 — no ollama / daemon down: CLI + deterministic still surface
        ollama = []

    # Ollama's cloud tags use two conventions: `:cloud` (simple) and
    # `:<size>-cloud` (the newer variant tag, e.g. `qwen3-coder:480b-cloud`).
    # Both are Ollama-hosted models; the tag string is what tells us so.
    def _is_cloud(tag: str) -> bool:
        suffix = tag.rsplit(":", 1)[-1] if ":" in tag else ""
        return suffix == "cloud" or suffix.endswith("-cloud")

    ollama_cloud = [t for t in ollama if _is_cloud(t)]
    ollama_local = [t for t in ollama if not _is_cloud(t)]
    # SUBSTRATE_CLI_ADAPTERS, when set, limits discovery to the comma-separated names it lists
    # (empty: none), as OLLAMA_BASE_URL moves the Ollama side. The offline gates set both, so the
    # roster they bind from does not depend on what this machine has installed.
    allowed_env = os.environ.get("SUBSTRATE_CLI_ADAPTERS")
    allowed = (
        None if allowed_env is None else {n.strip() for n in allowed_env.split(",") if n.strip()}
    )
    cli = sorted(
        name
        for name, entry in KNOWN_CLI_ADAPTERS.items()
        if (allowed is None or name in allowed)
        and (cmd := entry.get("command"))
        and isinstance(cmd, list)
        and shutil.which(cmd[0])
    )
    # The CLI entries with a login_command the AuthPromptCard can host.
    cli_login_supported = sorted(
        name for name in cli if KNOWN_CLI_ADAPTERS[name].get("login_command")
    )
    # Default preference: a verified-agentic cloud tag, then the first installed CLI, then the
    # first Ollama tag, then deterministic. A harness that must not pay cloud tokens opens the
    # terminal with ?driver=deterministic (reveal.ts reads window.location.search), which wins
    # over this default.
    prefer = [
        "kimi-k2.7-code:cloud",
        "glm-5.2:cloud",
        "nemotron-3-super:cloud",
        "deepseek-v4-pro:cloud",
    ]
    default = next(
        (m for m in prefer if m in ollama),
        cli[0] if cli else (ollama[0] if ollama else "deterministic"),
    )
    # Per-CLI version probe. Each entry carries source="live" when the CLI's own list command
    # answered, source="curated" when the fallback applied. The dropdown reads both alike.
    version_trees: dict[str, dict[str, Any]] = {}
    for name in cli:
        tree = cli_versions.probe_cli_versions(app, name)
        if tree.get("families"):
            version_trees[name] = tree
    reasoning_levels = {
        name: resolver.model_reasoning(app, name) for name in [*ollama, *cli, "deterministic"]
    }
    return {
        "models": [*ollama, *cli, "deterministic"],  # flat list — legacy consumers
        "cli": cli,
        "reasoning_levels": reasoning_levels,
        "cli_login_supported": cli_login_supported,
        "cli_versions": version_trees,
        "ollama_cloud": ollama_cloud,
        "ollama_local": ollama_local,
        "testing": ["deterministic"],
        "default": default,
    }
