# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the roles of an application run in a folder made for the run and removed after it."""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from support.folder_program import folders_programs_ran_in
from support.serving import call, serving

import server
from topologies.session.session_management import state_folders


@pytest.mark.timeout(30)
def test_best_of_n_roles_run_in_a_run_folder_removed_after(
    app: server.App,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ran_in = folders_programs_ran_in(app, tmp_path / "folders.txt", monkeypatch)
    sb = tmp_path / "sessions"
    monkeypatch.setattr(state_folders, "sessions_base", lambda: sb)
    app.applications.load()
    with serving(app) as base:
        status, body = call(
            "POST",
            base + "/api/topology/best_of_n_verified/run",
            {
                "inputs": {
                    "task": "say hi",
                    "drafter_model": "claude",
                    "verify_model": "claude",
                    "n": 1,
                    "max_rounds": 1,
                }
            },
            timeout=60,
        )
    assert status == 200, body
    folders = ran_in()
    assert len(folders) == 1, folders
    (folder,) = folders
    assert folder.resolve() != Path(os.getcwd()).resolve()
    assert not folder.exists(), "the run folder outlived the run"
