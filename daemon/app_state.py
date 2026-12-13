# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The state the request handlers share: the session registry, the caches, the runs in flight."""

from __future__ import annotations

import functools
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from daemon.record_io import tail_seq
from daemon.sessions.build import build_session_topology_from_manifest
from daemon.trace import report_run_faulted
from orchestration.applications.one_shot_runs import OneShotRuns
from orchestration.drivers.cli_versions import CliVersions
from orchestration.drivers.ollama_probe import OllamaProbe
from orchestration.drivers.responders import Responders
from orchestration.language.child_process import LanguageChildren
from orchestration.language.views_cache import LanguageViews
from orchestration.records.catalog import RecordCatalog
from orchestration.state_folders import sessions_base
from substrate.cli.interpreter import own_interpreter_env
from substrate_boundary import (
    DriverContextCache,
    SessionRegistry,
    TaskTable,
    api,
    run_table,
)


@dataclass
class App:
    registry: SessionRegistry | None = None
    tasks: TaskTable = field(default_factory=lambda: TaskTable(api.substrate_home() / "bash"))
    runs: run_table.RunTable = field(default_factory=run_table.RunTable)
    applications: dict[str, Any] = field(default_factory=dict)
    one_shot_runs: OneShotRuns = field(init=False)
    shutdown_started: threading.Event = field(default_factory=threading.Event)
    language_views: LanguageViews = field(
        default_factory=lambda: LanguageViews(LanguageChildren(own_interpreter_env))
    )
    cli_versions: CliVersions = field(default_factory=CliVersions)
    ollama_probe: OllamaProbe = field(default_factory=OllamaProbe)
    responders: Responders = field(init=False)
    cli_pty_lock: threading.Lock = field(default_factory=threading.Lock)
    cli_pty_sessions: dict[str, dict[str, Any]] = field(default_factory=dict)
    records: RecordCatalog = field(default_factory=RecordCatalog)
    assay_cache: dict[str, tuple[float, dict[str, object]]] = field(default_factory=dict)
    driver_context_cache: DriverContextCache = field(default_factory=DriverContextCache)

    def __post_init__(self) -> None:
        self.responders = Responders(self.cli_versions, self.ollama_probe, sessions_base)
        self.one_shot_runs = OneShotRuns(
            applications=lambda: self.applications,
            responders=self.responders,
            registry=lambda: self.registry,
            tail_seq=tail_seq,
            on_fault=report_run_faulted,
        )

    def install_registry(
        self, base: Path | None = None, *, turn_queue_cap: int = 4, auto_boot: bool = True
    ) -> SessionRegistry:
        self.registry = SessionRegistry(
            base=base,
            session_topology_factory=functools.partial(build_session_topology_from_manifest, self),
            turn_queue_cap=turn_queue_cap,
            auto_boot=auto_boot,
        )
        self.register_session_end_cleanups(self.registry)
        return self.registry

    def register_session_end_cleanups(self, registry: SessionRegistry) -> None:

        def stop_tasks(session_id: str, because: str) -> None:
            self.tasks.stop_owner(session_id, because)

        def stop_runs(session_id: str, _because: str) -> None:
            self.runs.stop_owner(session_id)

        registry.register_on_session_end(stop_tasks)
        registry.register_on_session_end(stop_runs)
