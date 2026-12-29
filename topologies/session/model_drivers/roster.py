# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The models a session can be given: Ollama's, the installed drivers, and the deterministic one."""

from __future__ import annotations

import os
import shutil
import urllib.request

import msgspec
from substrate_language_models.ollama.connection import ollama_base_url

from topologies.session.model_drivers.cli_catalog import KNOWN_CLI_ADAPTERS
from topologies.session.model_drivers.cli_versions import CliVersions, VersionTree
from topologies.session.model_drivers.ollama_probe import OllamaProbe, ReasoningLevels

_DETERMINISTIC = "deterministic"
_TAGS_TIMEOUT_S = 2
_PREFERRED = (
    "kimi-k2.7-code:cloud",
    "glm-5.2:cloud",
    "nemotron-3-super:cloud",
    "deepseek-v4-pro:cloud",
)


def _ollama_models() -> list[str]:
    try:
        with urllib.request.urlopen(  # noqa: S310 — Ollama's address
            f"{ollama_base_url()}/api/tags", timeout=_TAGS_TIMEOUT_S
        ) as response:
            tags = msgspec.json.decode(response.read())
        return sorted(str(model["name"]) for model in tags.get("models", []) if model.get("name"))
    except Exception:  # noqa: BLE001 — no Ollama: the drivers and the deterministic model still list
        return []


def _is_cloud(model: str) -> bool:
    tag = model.rsplit(":", 1)[-1] if ":" in model else ""
    return tag == "cloud" or tag.endswith("-cloud")


def _allowed_drivers() -> set[str]:
    named = os.environ.get("SUBSTRATE_CLI_ADAPTERS")
    if named is None:
        return set(KNOWN_CLI_ADAPTERS)
    return {name.strip() for name in named.split(",")}


def _installed_drivers() -> list[str]:
    allowed = _allowed_drivers()
    return sorted(
        name
        for name, driver in KNOWN_CLI_ADAPTERS.items()
        if name in allowed and driver.command and shutil.which(driver.command[0])
    )


def _default_model(ollama: list[str], drivers: list[str]) -> str:
    preferred = [model for model in _PREFERRED if model in ollama]
    return next(iter([*preferred, *drivers, *ollama]), _DETERMINISTIC)


def _listed_levels(tree: VersionTree) -> ReasoningLevels:
    return ReasoningLevels(tree.reasoning.get(tree.default_family or "", ()))


def agent_models(versions: CliVersions, probe: OllamaProbe) -> dict[str, object]:
    ollama = _ollama_models()
    drivers = _installed_drivers()
    models = [*ollama, *drivers, _DETERMINISTIC]
    trees = {name: versions.probe(name) for name in drivers}
    return {
        "models": models,
        "cli": drivers,
        "reasoning_levels": {
            name: _listed_levels(trees[name]) if name in trees else probe.reasoning(name)
            for name in models
        },
        "cli_login_supported": [name for name in drivers if KNOWN_CLI_ADAPTERS[name].login_command],
        "cli_versions": {name: tree for name, tree in trees.items() if tree.families},
        "ollama_cloud": [model for model in ollama if _is_cloud(model)],
        "ollama_local": [model for model in ollama if not _is_cloud(model)],
        "testing": [_DETERMINISTIC],
        "default": _default_model(ollama, drivers),
    }
