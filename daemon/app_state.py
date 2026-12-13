# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The state the request handlers share: the session owners, the caches, the runs in flight."""

from __future__ import annotations

import functools
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, cast

from daemon.record_io import tail_seq
from daemon.trace import report_run_faulted
from orchestration.applications.one_shot_runs import OneShotRuns
from orchestration.drivers.cli_versions import CliVersions
from orchestration.drivers.context_window import DriverContextCache
from orchestration.drivers.ollama_probe import OllamaProbe
from orchestration.drivers.responders import Responders
from orchestration.language.child_process import LanguageChildren
from orchestration.language.views_cache import LanguageViews
from orchestration.opening.from_manifest import SessionOpening, topology_from_manifest
from orchestration.records.catalog import RecordCatalog
from orchestration.runs.run_record import ParentLink
from orchestration.session_runs import run_table
from orchestration.sessions import Sessions
from orchestration.state_folders import sessions_base
from substrate import substrate_home
from substrate.agents.tools.background_tasks import TaskTable
from substrate.cli.interpreter import own_interpreter_env


@dataclass
class App:
    sessions: Sessions | None = None
    tasks: TaskTable = field(default_factory=lambda: TaskTable(substrate_home() / "bash"))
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
    opening: SessionOpening = field(init=False)

    def __post_init__(self) -> None:
        self.responders = Responders(self.cli_versions, self.ollama_probe, sessions_base)
        self.one_shot_runs = OneShotRuns(
            applications=lambda: self.applications,
            responders=self.responders,
            catalog=lambda: None if self.sessions is None else self.sessions.catalog,
            tail_seq=tail_seq,
            on_fault=report_run_faulted,
        )
        self.opening = SessionOpening(
            responders=self.responders,
            ollama_probe=self.ollama_probe,
            tasks=self.tasks,
            runs=self.runs,
            applications=lambda: self.applications,
            one_shot_runs=self.one_shot_runs,
            context_cache=self.driver_context_cache,
            sessions=lambda: cast(Sessions, self.sessions),
        )

    def install_registry(
        self, base: Path | None = None, *, turn_queue_cap: int = 4, auto_boot: bool = True
    ) -> Sessions:
        self.sessions = Sessions(
            base=base,
            session_topology_factory=functools.partial(topology_from_manifest, self.opening),
            turn_queue_cap=turn_queue_cap,
            auto_boot=auto_boot,
        )
        self.register_session_end_cleanups(self.sessions)
        return self.sessions

    def register_session_end_cleanups(self, sessions: Sessions) -> None:

        def stop_tasks(session_id: str, because: str) -> None:
            self.tasks.stop_owner(session_id, because)

        def stop_runs(session_id: str, _because: str) -> None:
            self.runs.stop_runs_of(ParentLink(session_id))

        sessions.end_callbacks.register(stop_tasks)
        sessions.end_callbacks.register(stop_runs)
