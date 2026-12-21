# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The owners a driver test builds its responders from."""

from __future__ import annotations

from pathlib import Path

import pytest

from topologies.session.model_drivers.cli_versions import CliVersions
from topologies.session.model_drivers.context_window import DriverContextCache
from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.model_drivers.responders import Responders


@pytest.fixture
def versions() -> CliVersions:
    return CliVersions()


@pytest.fixture
def probe() -> OllamaProbe:
    return OllamaProbe()


@pytest.fixture
def responders(versions: CliVersions, probe: OllamaProbe, tmp_path: Path) -> Responders:
    return Responders(versions, probe, lambda: tmp_path / "sessions")


@pytest.fixture
def cache() -> DriverContextCache:
    return DriverContextCache()
