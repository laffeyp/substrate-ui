# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Scenes that stop the daemon with SIGTERM while work is in flight, and note what it printed,
how it exited, what it left on disk and in the trace, and which stand-in processes outlived it."""

from __future__ import annotations

import re
import threading
import time
from typing import Any

from support.quit_daemon import post_without_waiting, process_alive, wait_for
from scene import Scene
from scenes_work import started_work

SHUTDOWN_LINE = re.compile(
    r"^(SIGTERM received.*|shutdown: .*|parent process died.*|\[shutdown\].*)$", re.M
)
SETTLE_SECONDS = 1.0
IN_FLIGHT_SECONDS = 120


def stand_in_processes(scene: Scene) -> list[int]:
    return [
        process_id
        for role in ("run_driver", "step")
        for process_id in scene.daemon.stand_in_ids(role)
    ]


def after_quit(scene: Scene, labels: dict[str, str]) -> None:
    outcome = scene.daemon.quit()
    scene.note("exit code", outcome.code)
    scene.note(
        "shutdown lines printed",
        SHUTDOWN_LINE.findall((scene.daemon.root / "daemon.out").read_text()),
    )
    scene.note("session manifests on disk", scene.manifests_on_disk())
    time.sleep(SETTLE_SECONDS)
    alive = [process_id for process_id in stand_in_processes(scene) if process_alive(process_id)]
    scene.note("stand-in processes alive after the exit", len(alive))
    for session_id, label in labels.items():
        record = scene.daemon.state_home / "sessions" / session_id / "record"
        if record.exists():
            scene.kinds(f"record kinds of {label}", record)


def sigterm_with_turns(scene: Scene) -> None:
    labels: dict[str, str] = {}
    labels[scene.create("deterministic")[0]] = "fresh"
    rest, _ = scene.create("deterministic")
    scene.http(
        "turn of the session at rest", "POST", f"/api/session/{rest}/turn", {"text": "hello"}
    )
    labels[rest] = "rest"
    ended, _ = scene.create("deterministic")
    scene.http(
        "turn of the session to end", "POST", f"/api/session/{ended}/turn", {"text": "hello"}
    )
    scene.http("session ended", "POST", f"/api/session/{ended}/end", {})
    labels[ended] = "ended"
    running, _ = scene.create("claude")
    labels[running] = "running"
    first, first_answers = scene.turn_in_background(running, f"SLOW {IN_FLIGHT_SECONDS}")
    wait_for(lambda: scene.daemon.stand_in_ids("step"), "a step started")
    queued, queued_answers = scene.turn_in_background(running, "the queued turn")
    time.sleep(SETTLE_SECONDS)
    after_quit(scene, labels)
    for thread in (first, queued):
        thread.join(30)
    scene.note("answer of the running turn", first_answers)
    scene.note("answer of the queued turn", queued_answers)
    scene.note("turns still waiting", [first.is_alive(), queued.is_alive()])


def sigterm_with_work(scene: Scene) -> None:
    session_id, _ = scene.create("claude")
    work = started_work(scene, session_id, "quit")
    scene.note("run driver alive before the quit", process_alive(work["driver"]))
    scene.note("task alive before the quit", process_alive(work["task"]["pid"]))
    after_quit(scene, {session_id: "held work"})
    scene.note("run driver alive after the exit", process_alive(work["driver"]))
    scene.note("task alive after the exit", process_alive(work["task"]["pid"]))


def sigterm_with_application_runs(scene: Scene) -> None:
    inputs: dict[str, Any] = {
        "task": "HELDRUN application",
        "drafter_model": "claude",
        "verify_model": "claude",
        "n": 1,
        "max_rounds": 1,
    }
    awaited: list[tuple[int, dict[str, Any]]] = []
    path = "/api/topology/best_of_n_verified/run"
    waiting = threading.Thread(
        target=post_without_waiting,
        args=(scene.daemon, path, {"inputs": inputs, "await_completion": True}, awaited),
        daemon=True,
    )
    waiting.start()
    wait_for(lambda: scene.daemon.stand_in_ids("run_driver"), "the awaited run's driver started")
    scene.name_runs_started_so_far()
    scene.trace_in_any_order = True
    scene.http("run in the background", "POST", path, {"inputs": inputs, "await_completion": False})
    wait_for(
        lambda: len(scene.daemon.stand_in_ids("run_driver")) > 1,
        "the background run's driver started",
    )
    drivers = scene.daemon.stand_in_ids("run_driver")
    scene.note("run drivers alive before the quit", [process_alive(driver) for driver in drivers])
    after_quit(scene, {})
    waiting.join(30)
    scene.note("answer of the awaited run", awaited)
    scene.note("run drivers alive after the exit", [process_alive(driver) for driver in drivers])
