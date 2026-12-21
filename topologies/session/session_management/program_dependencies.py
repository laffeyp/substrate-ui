# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What the sessions need of the program that holds them, as Protocols."""

from __future__ import annotations

from typing import Any, Protocol

from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.model_drivers.responders import Responders
from topologies.session.session_management.background_work import BackgroundWork
from topologies.session.session_tools.run_topology import ApplicationStarter


class Applications(Protocol):
    def specs(self) -> dict[str, Any]: ...


class SessionProgram(Protocol):
    @property
    def responders(self) -> Responders: ...

    @property
    def ollama_probe(self) -> OllamaProbe: ...

    @property
    def background_work(self) -> BackgroundWork: ...

    @property
    def applications(self) -> Applications: ...

    @property
    def one_shot_runs(self) -> ApplicationStarter: ...
