# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 229: nothing the program started outlives it.

A served daemon, a stand-in command-line driver that sleeps, and SIGTERM. Four runs in flight at
the quit: a held run whose parent is at rest, a held run whose parent's turn holds its lock past the
sweep's wait, an application run started in the background, and an application run a caller awaits.
In each, the stand-in's process id is gone within one second of the daemon's exit, the daemon exits
before its hard limit, and the run's record is whole.
"""

from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Any

import pytest
from support.quit_daemon import (
    QuitDaemon,
    make_repository,
    post_without_waiting,
    wait_for,
)
from backend import process
from substrate import RUN_FINALISED, has_torn_tail, read_record

APPLICATION_RUN = "/api/topology/best_of_n_verified/run"
APPLICATION_INPUTS = {
    "task": "HELDRUN application",
    "drafter_model": "claude",
    "verify_model": "claude",
    "n": 1,
    "max_rounds": 1,
}
HELD_RUN_TURN = 'CALL c1 build {"task": "HELDRUN held"}'


def record_kinds(record_root: Path) -> list[str]:
    return [envelope["kind"] for envelope in read_record(record_root)]


def start_held_run(served: QuitDaemon, root: Path) -> tuple[str, int, Path]:
    repository = make_repository(root / "repository")
    status, created = served.call(
        "POST",
        "/api/session",
        {"driver": "claude", "workspace": str(repository), "make_repository": False},
    )
    assert status == 200, created
    session_id = created["session_id"]
    status, turn = served.call(
        "POST", f"/api/session/{session_id}/turn", {"text": HELD_RUN_TURN}, timeout=120
    )
    assert status == 200, turn
    driver = served.wait_for_run_driver()
    runs = served.call("GET", f"/api/session/{session_id}/runs")[1]["runs"]
    return session_id, driver, Path(runs[0]["sessions"][0]["record_root"])


def quit_and_check(served: QuitDaemon, drivers: list[int]) -> None:
    outcome = served.quit()
    assert outcome.code == 0, f"exit code {outcome.code}"
    assert outcome.seconds < process.SHUTDOWN_HARD_DEADLINE_S, f"quit took {outcome.seconds:.1f} s"
    left = served.still_alive_after(drivers, 1.0)
    assert left == [], f"stand-in processes still running after the daemon exited: {left}"


def closing_tags(root: Path) -> list[tuple[str, str]]:
    records = [
        json.loads(line) for line in (root / "trace" / "server.jsonl").read_text().splitlines()
    ]
    return [
        (record["name"], record["payload"].get("status", ""))
        for record in records
        if record["name"] in ("APPLICATION_RUN_STARTED", "APPLICATION_RUN_FINISHED", "RUN_FAULTED")
    ]


def assert_record_whole(record_root: Path) -> list[str]:
    assert not has_torn_tail(record_root), f"{record_root} has a torn tail"
    return record_kinds(record_root)


def application_record_root(served: QuitDaemon) -> Path:
    folders = wait_for(
        lambda: sorted((served.state_home / "runs").glob("*.record")), "the run's record exists"
    )
    assert len(folders) == 1
    return Path(folders[0])


@pytest.mark.timeout(180)
def test_a_held_run_whose_parent_is_at_rest_does_not_outlive_the_daemon(tmp_path: Path) -> None:
    with QuitDaemon(tmp_path) as served:
        _session_id, driver, record_root = start_held_run(served, tmp_path)
        quit_and_check(served, [driver])
        assert assert_record_whole(record_root)[-1] == RUN_FINALISED


@pytest.mark.timeout(180)
def test_a_held_run_whose_parent_holds_its_lock_past_the_wait_does_not_outlive_the_daemon(
    tmp_path: Path,
) -> None:
    with QuitDaemon(tmp_path, hold_locks=True) as served:
        session_id, driver, record_root = start_held_run(served, tmp_path)
        (tmp_path / f"hold-{session_id}").write_text("1")
        wait_for(lambda: (tmp_path / f"held-{session_id}").exists(), "the lock is held", 30)
        quit_and_check(served, [driver])
        assert assert_record_whole(record_root)[-1] == RUN_FINALISED


@pytest.mark.timeout(180)
def test_an_application_run_in_the_background_does_not_outlive_the_daemon(tmp_path: Path) -> None:
    with QuitDaemon(tmp_path) as served:
        status, started = served.call(
            "POST", APPLICATION_RUN, {"inputs": APPLICATION_INPUTS, "await_completion": False}
        )
        assert status == 200, started
        driver = served.wait_for_run_driver()
        quit_and_check(served, [driver])
        assert_record_whole(Path(started["record_root"]))
    assert closing_tags(tmp_path) == [
        ("APPLICATION_RUN_STARTED", ""),
        ("APPLICATION_RUN_FINISHED", "finalised"),
    ]


@pytest.mark.timeout(180)
def test_an_application_run_a_caller_awaits_does_not_outlive_the_daemon(tmp_path: Path) -> None:
    answers: list[tuple[int, dict[str, Any]]] = []
    with QuitDaemon(tmp_path) as served:
        caller = threading.Thread(
            target=post_without_waiting,
            args=(served, APPLICATION_RUN, {"inputs": APPLICATION_INPUTS}, answers),
            daemon=True,
        )
        caller.start()
        driver = served.wait_for_run_driver()
        record_root = application_record_root(served)
        quit_and_check(served, [driver])
        caller.join(10)
        assert_record_whole(record_root)
        assert answers, "the caller that awaited the run got a dropped connection"
    assert closing_tags(tmp_path) == [
        ("APPLICATION_RUN_STARTED", ""),
        ("APPLICATION_RUN_FINISHED", "finalised"),
    ]
