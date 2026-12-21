# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A run held inside each window the stop can open on it: registered but not yet on a loop, asked
whether the stop has begun, and registered but not yet started. The sweep sees the run or the run
is refused; a run on its way up is stopped within the same grace; liveness is the run's done
event."""

from __future__ import annotations

import threading
from pathlib import Path

import pytest
from support.run_windows import PARENT
from support.run_windows import capture
from support.run_windows import held_in_the_check
from support.run_windows import sleeping_topology
from support.run_windows import waiting_check
from topologies.session.build_and_review_runs.run_table import RunTable
from topologies.session.events import RunSession
from topologies.session.exceptions import StoppingError


@pytest.mark.timeout(30)
def test_a_held_run_that_gets_its_loop_after_the_stop_began_is_stopped(tmp_path: Path) -> None:
    check, reached, release = waiting_check()
    table = RunTable(check)
    record = tmp_path / "record"
    sessions = [RunSession("s_r_late", "worker", str(record))]
    starter = threading.Thread(
        target=lambda: table.start(PARENT, "r_late", "build", sessions, sleeping_topology(), record)
    )
    starter.start()
    try:
        assert reached.wait(10)
        assert table.in_flight()
        threading.Timer(1.2, release.set).start()
        table.stop_every_run(2.0)
        starter.join(10)
        assert not table.in_flight()
    finally:
        release.set()
        starter.join(10)
        table.stop_every_run(2.0)


@pytest.mark.timeout(30)
def test_a_held_run_is_in_the_table_while_its_check_is_made_and_leaves_it_when_refused(
    tmp_path: Path,
) -> None:
    check, reached, release = held_in_the_check()
    table = RunTable(check)
    raised: list[BaseException] = []
    starter = threading.Thread(
        target=capture(
            raised,
            lambda: table.start(
                PARENT, "r_checked", "build", [], sleeping_topology(), tmp_path / "record"
            ),
        )
    )
    starter.start()
    try:
        assert reached.wait(10)
        assert table.in_flight()
    finally:
        release.set()
        starter.join(10)
    assert len(raised) == 1 and isinstance(raised[0], StoppingError)
    assert not table.in_flight()
    assert table.listing(PARENT) == []
