# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
from __future__ import annotations

from typing import Protocol
from launch.catalog import ApplicationCatalog
from launch.one_shot_runs import OneShotRuns
from topologies.session.session_management.background_work import BackgroundWork
from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.model_drivers.responders import Responders


class SessionProgram(Protocol):
    responders: Responders
    ollama_probe: OllamaProbe
    background_work: BackgroundWork
    applications: ApplicationCatalog
    one_shot_runs: OneShotRuns
