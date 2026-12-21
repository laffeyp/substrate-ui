# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Starts the daemon with a watcher that takes a session's turn lock when the test writes a
`hold-<session id>` file, and answers with a `held-<session id>` file. No turn sent through the
daemon holds its lock past the sweep's wait; this does, the way a wedged turn would."""

from __future__ import annotations

import glob
import os
import sys
import threading
import time
from pathlib import Path
from typing import Any

REPOSITORY = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPOSITORY))

import backend.app_state as app_state  # noqa: E402

captured: dict[str, Any] = {}
installed = app_state.App.install_registry


def capturing_install(self: Any, *arguments: Any, **keywords: Any) -> Any:
    captured["app"] = self
    return installed(self, *arguments, **keywords)


app_state.App.install_registry = capturing_install  # type: ignore[method-assign]


def hold_requested_locks() -> None:
    hold_directory = os.environ["QUIT_HOLD_DIRECTORY"]
    held: set[str] = set()
    while True:
        for hold_file in glob.glob(os.path.join(hold_directory, "hold-*")):
            session_id = os.path.basename(hold_file)[len("hold-") :]
            if session_id in held:
                continue
            held.add(session_id)
            captured["app"].sessions.turn_queue.lock_for(session_id).acquire()
            Path(hold_directory, "held-" + session_id).write_text("1")
        time.sleep(0.05)


threading.Thread(target=hold_requested_locks, daemon=True).start()

import server  # noqa: E402

server.main()
