# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""SUBSTRATE_CLI_ADAPTERS limits which CLIs `/api/models` discovers.

The offline Electron gates set it empty, with OLLAMA_BASE_URL on a closed port, so the roster
they bind from does not depend on what the machine has installed. Unset, every installed CLI is
discovered, as before.
"""

from __future__ import annotations

import pytest

from topologies.session.model_drivers import cli_catalog
from topologies.session.model_drivers import roster
from topologies.session.model_drivers.cli_versions import CliVersions, ListSource, VersionTree
from topologies.session.model_drivers.ollama_probe import OllamaProbe


@pytest.fixture
def every_cli_installed(monkeypatch: pytest.MonkeyPatch) -> CliVersions:
    versions = CliVersions()
    monkeypatch.setattr("shutil.which", lambda command: f"/bin/{command}")
    monkeypatch.setattr(
        versions, "probe", lambda name: VersionTree((), None, ListSource.UNREAD, unread="-")
    )
    monkeypatch.setenv("OLLAMA_BASE_URL", "http://127.0.0.1:9")
    return versions


def _cli(versions: CliVersions) -> list[str]:
    return list(roster.agent_models(versions, OllamaProbe())["cli"])  # type: ignore[arg-type]


def test_unset_discovers_every_installed_cli(
    every_cli_installed: CliVersions, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("SUBSTRATE_CLI_ADAPTERS", raising=False)
    assert _cli(every_cli_installed) == sorted(
        name for name, driver in cli_catalog.KNOWN_CLI_ADAPTERS.items() if driver.command
    )


def test_empty_discovers_none_and_leaves_deterministic(
    every_cli_installed: CliVersions, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("SUBSTRATE_CLI_ADAPTERS", "")
    listed = roster.agent_models(every_cli_installed, OllamaProbe())
    assert listed["cli"] == []
    assert listed["models"] == ["deterministic"]
    assert listed["default"] == "deterministic"


def test_named_list_discovers_only_those(
    every_cli_installed: CliVersions, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("SUBSTRATE_CLI_ADAPTERS", "codex, claude")
    assert _cli(every_cli_installed) == ["claude", "codex"]
