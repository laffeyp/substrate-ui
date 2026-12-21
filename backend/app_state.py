# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The state the request handlers share: the session owners, the caches, the runs in flight."""

from __future__ import annotations

import threading
from pathlib import Path
from typing import Any

from backend.trace import (
    report_model_probe_failed,
    report_run_faulted,
    report_run_finished,
    report_run_started,
    report_session_created,
)
from backend.application_services.owners import ProgramOwners
from substrate_command_line.interpreter import own_interpreter_env


class App(ProgramOwners):
    def __init__(
        self, base: Path | None = None, *, turn_queue_cap: int = 4, auto_boot: bool = True
    ) -> None:
        super().__init__(
            base,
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
        self.cli_pty_lock = threading.Lock()
        self.cli_pty_sessions: dict[str, dict[str, Any]] = {}
        self.assay_cache: dict[str, tuple[float, dict[str, object]]] = {}

    def _refuse_while_stopping(self) -> None:
        self.program_stop.refuse_while_stopping()
