# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A clear does not delete the record of an application run that is starting.

`OneShotRuns.start` made the record folder before it registered the run, and the clear read the live
ids once and then walked the folder, so a start held between the two lost its record. The run is
registered first now, and the clear asks `is_live` just before each delete.
"""

from __future__ import annotations

import threading
from pathlib import Path

import pytest
import server
from support.serving import call, serving

from backend.applications.one_shot_runs import StartedRun
from topologies.session.session_management import state_folders

INPUTS = {
    "task": "double 3",
    "drafter_model": "deterministic",
    "verify_model": "deterministic",
    "n": 1,
    "max_rounds": 1,
}


@pytest.mark.timeout(60)
def test_a_clear_keeps_the_record_of_a_run_held_between_its_folder_and_its_start(
    app: server.App, monkeypatch: pytest.MonkeyPatch
) -> None:
    app.applications.load()
    reached, release = threading.Event(), threading.Event()
    make_folder = Path.mkdir

    def make_and_hold(folder: Path, *given: object, **settings: object) -> None:
        make_folder(folder, *given, **settings)
        if folder.name.startswith("s_topo_"):
            reached.set()
            release.wait(30)

    earlier = set(state_folders.runs_dir().glob("s_topo_*.record"))
    monkeypatch.setattr(Path, "mkdir", make_and_hold)
    started: list[StartedRun] = []
    starter = threading.Thread(
        target=lambda: started.append(
            app.one_shot_runs.start("best_of_n_verified", INPUTS, await_completion=True)
        )
    )
    starter.start()
    try:
        assert reached.wait(20)
        records = sorted(set(state_folders.runs_dir().glob("s_topo_*.record")) - earlier)
        assert len(records) == 1
        with serving(app) as base:
            call("POST", base + "/api/runs/clear", None)
        assert records[0].exists()
    finally:
        release.set()
        starter.join(30)
    assert started and started[0].status == "finalised"
