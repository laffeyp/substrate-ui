# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The owners of the program's shared work, each built once and handed what it needs."""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path

from backend.application_services.shutdown import ProgramStop
from backend.applications.catalog import ApplicationCatalog
from backend.applications.one_shot_runs import OneShotRuns, StartReport
from topologies.session.language_analysis.child_process import LanguageChildren
from topologies.session.language_analysis.views_cache import LanguageViews
from topologies.session.model_drivers.cli_versions import CliVersions
from topologies.session.model_drivers.ollama_probe import OllamaProbe
from topologies.session.model_drivers.responders import Responders
from topologies.session.session_management.background_work import BackgroundWork
from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.sessions import Sessions
from topologies.session.session_management.state_folders import sessions_base
from topologies.session.session_records.catalog import RecordCatalog


class ProgramOwners:
    def __init__(
        self,
        base: Path | None = None,
        *,
        turn_queue_cap: int = 4,
        auto_boot: bool = True,
        child_environment: Callable[[], dict[str, str]],
        on_model_probe_failed: Callable[[str, BaseException], None],
        on_run_faulted: Callable[[str, BaseException, str], None],
        on_run_started: StartReport,
        on_run_finished: Callable[[str, str, str, int], None],
        on_session_created: Callable[[SessionManifest], None],
        refuse_while_stopping: Callable[[], None],
    ) -> None:
        self.applications = ApplicationCatalog()
        self.records = RecordCatalog()
        self.language_views = LanguageViews(LanguageChildren(child_environment))
        self.cli_versions = CliVersions()
        self.ollama_probe = OllamaProbe(on_unreachable=on_model_probe_failed)
        self.responders = Responders(self.cli_versions, self.ollama_probe, sessions_base)
        self.background_work = BackgroundWork(refuse_while_stopping)
        self.one_shot_runs = OneShotRuns(
            applications=self.applications.specs,
            responders=self.responders,
            catalog=self._session_catalog,
            on_fault=on_run_faulted,
            on_started=on_run_started,
            on_finished=on_run_finished,
            refuse_while_stopping=refuse_while_stopping,
        )
        self.sessions = Sessions(
            base=base,
            program=self,
            turn_queue_cap=turn_queue_cap,
            auto_boot=auto_boot,
            on_session_created=on_session_created,
            refuse_while_stopping=refuse_while_stopping,
        )
        self.program_stop = ProgramStop(
            self.language_views,
            self.background_work,
            self.one_shot_runs,
            self.sessions.catalog,
            self.sessions.ending,
        )
        self.background_work.register_end_cleanups(self.sessions.end_callbacks)

    def _session_catalog(self) -> SessionCatalog:
        return self.sessions.catalog
