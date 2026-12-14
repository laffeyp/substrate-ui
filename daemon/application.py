# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The program owners and daemon state shared by the request handlers and listeners."""

from __future__ import annotations

import threading
from pathlib import Path
from typing import Any

from daemon.trace import (
    report_model_probe_failed,
    report_run_faulted,
    report_run_finished,
    report_run_started,
    report_session_created,
)
from orchestration.sessions import ProgramOwners
from substrate.cli.interpreter import own_interpreter_env


class App:
    def __init__(
        self, sessions_folder: Path, *, turn_queue_cap: int = 4, auto_boot: bool = True
    ) -> None:
        owners = ProgramOwners(
            sessions_folder=sessions_folder,
            turn_queue_cap=turn_queue_cap,
            auto_boot=auto_boot,
            child_environment=own_interpreter_env,
            on_model_probe_failed=report_model_probe_failed,
            on_run_faulted=report_run_faulted,
            on_run_started=report_run_started,
            on_run_finished=report_run_finished,
            on_session_created=report_session_created,
            refuse_while_stopping=self._refuse_while_stopping,
        )
        self.sessions = owners.sessions
        self.opening = owners.opening
        self.applications = owners.applications
        self.records = owners.records
        self.language_views = owners.language_views
        self.cli_versions = owners.cli_versions
        self.ollama_probe = owners.ollama_probe
        self.responders = owners.responders
        self.background_work = owners.background_work
        self.one_shot_runs = owners.one_shot_runs
        self.program_stop = owners.program_stop
        self.cli_pty_lock = threading.Lock()
        self.cli_pty_sessions: dict[str, dict[str, Any]] = {}
        self.assay_cache: dict[str, tuple[float, dict[str, object]]] = {}

    def _refuse_while_stopping(self) -> None:
        self.program_stop.refuse_while_stopping()
