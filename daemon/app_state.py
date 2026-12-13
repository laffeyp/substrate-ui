# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The state the request handlers share: the session owners, the caches, the runs in flight."""

from __future__ import annotations

import functools
import threading
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, cast

from orchestration.records.record_tail import tail_seq
from daemon.trace import (
    report_model_probe_failed,
    report_run_faulted,
    report_run_finished,
    report_run_started,
    report_session_created,
)
from orchestration.applications.catalog import ApplicationCatalog
from orchestration.applications.one_shot_runs import OneShotRuns
from orchestration.background_work import BackgroundWork
from orchestration.drivers.cli_versions import CliVersions
from orchestration.drivers.ollama_probe import OllamaProbe
from orchestration.drivers.responders import Responders
from orchestration.language.child_process import LanguageChildren
from orchestration.language.views_cache import LanguageViews
from orchestration.opening.from_manifest import SessionOpening, topology_from_manifest
from orchestration.records.catalog import RecordCatalog
from orchestration.sessions import Sessions
from orchestration.state_folders import sessions_base
from orchestration.stopping import ProgramStop
from substrate.cli.interpreter import own_interpreter_env


@dataclass
class App:
    sessions: Sessions | None = None
    background_work: BackgroundWork = field(init=False)
    applications: ApplicationCatalog = field(default_factory=ApplicationCatalog)
    one_shot_runs: OneShotRuns = field(init=False)
    language_views: LanguageViews = field(
        default_factory=lambda: LanguageViews(LanguageChildren(own_interpreter_env))
    )
    cli_versions: CliVersions = field(default_factory=CliVersions)
    ollama_probe: OllamaProbe = field(
        default_factory=lambda: OllamaProbe(on_unreachable=report_model_probe_failed)
    )
    responders: Responders = field(init=False)
    cli_pty_lock: threading.Lock = field(default_factory=threading.Lock)
    cli_pty_sessions: dict[str, dict[str, Any]] = field(default_factory=dict)
    records: RecordCatalog = field(default_factory=RecordCatalog)
    assay_cache: dict[str, tuple[float, dict[str, object]]] = field(default_factory=dict)
    program_stop: ProgramStop = field(init=False)
    opening: SessionOpening = field(init=False)

    def __post_init__(self) -> None:
        self.background_work = BackgroundWork(self._refuse_while_stopping)
        self.responders = Responders(self.cli_versions, self.ollama_probe, sessions_base)
        self.one_shot_runs = OneShotRuns(
            applications=self.applications.specs,
            responders=self.responders,
            catalog=lambda: None if self.sessions is None else self.sessions.catalog,
            tail_seq=tail_seq,
            on_fault=report_run_faulted,
            on_started=report_run_started,
            on_finished=report_run_finished,
            refuse_while_stopping=self._refuse_while_stopping,
        )
        self.program_stop = ProgramStop(
            self.language_views, self.background_work, self.one_shot_runs, lambda: self.sessions
        )
        self.opening = SessionOpening(
            responders=self.responders,
            ollama_probe=self.ollama_probe,
            tasks=self.background_work.tasks,
            runs=self.background_work.runs,
            applications=self.applications.specs,
            one_shot_runs=self.one_shot_runs,
            context_cache=self.responders.context_cache,
            sessions=lambda: cast(Sessions, self.sessions),
        )

    def _refuse_while_stopping(self) -> None:
        self.program_stop.refuse_while_stopping()

    def install_registry(
        self, base: Path | None = None, *, turn_queue_cap: int = 4, auto_boot: bool = True
    ) -> Sessions:
        self.sessions = Sessions(
            base=base,
            session_topology_factory=functools.partial(topology_from_manifest, self.opening),
            turn_queue_cap=turn_queue_cap,
            auto_boot=auto_boot,
            on_session_created=report_session_created,
            refuse_while_stopping=self._refuse_while_stopping,
        )
        self.background_work.register_end_cleanups(self.sessions.end_callbacks)
        return self.sessions
