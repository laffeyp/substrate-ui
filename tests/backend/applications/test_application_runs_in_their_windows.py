# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks an application's run in each window a stop can open on it: entered and checked, and
entered with no loop yet."""

from __future__ import annotations

import threading
from pathlib import Path

import pytest
from support.run_windows import INPUTS
from support.run_windows import capture
from support.run_windows import held_in_the_check
from support.run_windows import one_shot_runs
from support.run_windows import waiting_check
from topologies.session.session_management import state_folders
from topologies.session.exceptions import StoppingError
from topologies.session.exceptions import UnknownRunError
from backend.applications.one_shot_runs import ApplicationRun


@pytest.mark.timeout(30)
def test_an_application_run_that_gets_its_loop_after_the_stop_began_is_stopped(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    check, reached, release = waiting_check()
    runs = one_shot_runs(tmp_path, monkeypatch, check)
    starter = threading.Thread(
        target=lambda: runs.start("best_of_n_verified", INPUTS, await_completion=False)
    )
    starter.start()
    try:
        assert reached.wait(10)
        assert runs.in_flight()
        threading.Timer(0.5, release.set).start()
        runs.stop_every_run(2.0)
        assert not runs.in_flight()
    finally:
        release.set()
        starter.join(10)
        runs.stop_every_run(2.0)


@pytest.mark.timeout(30)
def test_an_application_run_is_in_the_table_while_its_check_is_made_and_leaves_it_when_refused(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    check, reached, release = held_in_the_check()
    runs = one_shot_runs(tmp_path, monkeypatch, check)
    earlier = set(state_folders.runs_dir().glob("s_topo_*.record"))
    raised: list[BaseException] = []
    starter = threading.Thread(
        target=capture(
            raised, lambda: runs.start("best_of_n_verified", INPUTS, await_completion=False)
        )
    )
    starter.start()
    try:
        assert reached.wait(10)
        assert runs.in_flight()
    finally:
        release.set()
        starter.join(10)
    assert len(raised) == 1 and isinstance(raised[0], StoppingError)
    assert not runs.in_flight()
    assert set(state_folders.runs_dir().glob("s_topo_*.record")) == earlier


@pytest.mark.timeout(30)
def test_a_registered_run_is_live_until_its_done_event_is_set_and_is_not_forgotten_before(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    runs = one_shot_runs(tmp_path, monkeypatch)
    registered = ApplicationRun(
        "s_topo_registered",
        "best_of_n_verified",
        tmp_path / "registered.record",
        started_at=0.0,
    )
    runs.register(registered)
    assert runs.is_live("s_topo_registered")
    runs.start("best_of_n_verified", INPUTS, await_completion=False)
    try:
        assert runs.is_live("s_topo_registered")
        registered.close()
        assert not runs.is_live("s_topo_registered")
        runs.start("best_of_n_verified", INPUTS, await_completion=False)
        with pytest.raises(UnknownRunError):
            runs.status("s_topo_registered")
    finally:
        runs.stop_every_run(2.0)
