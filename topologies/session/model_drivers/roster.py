# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The model roster: the Ollama tags and installed CLI drivers the terminal can pick."""

from __future__ import annotations

import os
from typing import Any

import msgspec
from substrate_language_models.ollama.connection import ollama_base_url

from topologies.session.model_drivers.cli_catalog import KNOWN_CLI_ADAPTERS
from topologies.session.model_drivers.cli_versions import CliVersions
from topologies.session.model_drivers.ollama_probe import OllamaProbe


def agent_models(versions: CliVersions, probe: OllamaProbe) -> dict[str, object]:
    import shutil
    import urllib.request as _u

    ollama: list[str] = []
    try:
        with _u.urlopen(f"{ollama_base_url()}/api/tags", timeout=2) as r:  # noqa: S310 - Ollama
            tags = msgspec.json.decode(r.read())
        ollama = sorted(str(m.get("name", "")) for m in tags.get("models", []) if m.get("name"))
    except Exception:  # noqa: BLE001 — no ollama / daemon down: CLI + deterministic still surface
        ollama = []

    def _is_cloud(tag: str) -> bool:
        suffix = tag.rsplit(":", 1)[-1] if ":" in tag else ""
        return suffix == "cloud" or suffix.endswith("-cloud")

    ollama_cloud = [t for t in ollama if _is_cloud(t)]
    ollama_local = [t for t in ollama if not _is_cloud(t)]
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
    cli_login_supported = sorted(
        name for name in cli if KNOWN_CLI_ADAPTERS[name].get("login_command")
    )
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
    version_trees: dict[str, dict[str, Any]] = {}
    for name in cli:
        tree = versions.probe(name)
        if tree.get("families"):
            version_trees[name] = tree
    reasoning_levels = {name: probe.reasoning(name) for name in [*ollama, *cli, "deterministic"]}
    return {
        "models": [*ollama, *cli, "deterministic"],
        "cli": cli,
        "reasoning_levels": reasoning_levels,
        "cli_login_supported": cli_login_supported,
        "cli_versions": version_trees,
        "ollama_cloud": ollama_cloud,
        "ollama_local": ollama_local,
        "testing": ["deterministic"],
        "default": default,
    }
