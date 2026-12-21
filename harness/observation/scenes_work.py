# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Scenes of work a session starts beside its turns: a delegate's child, a held run and its
background task, a tree of delegates ended or deleted, and interrupts where they can land."""

from __future__ import annotations

import time
from pathlib import Path
from typing import Any

from support.quit_daemon import wait_for
from scene import Scene

GONE_SECONDS = 10


def started_work(scene: Scene, session_id: str, label: str) -> dict[str, Any]:
    text = scene.call_line("bash", {"cmd": "sleep 600", "run_in_background": True})
    text += "\n" + scene.call_line("build", {"task": f"HELDRUN {label}"})
    scene.http(
        f"{label}: turn that starts work", "POST", f"/api/session/{session_id}/turn", {"text": text}
    )
    driver = scene.daemon.wait_for_run_driver()
    tasks = scene.quiet("GET", f"/api/session/{session_id}/tasks")["tasks"]
    return {"driver": driver, "task": tasks[0]}


def gone(scene: Scene, process_id: int) -> bool:
    return not scene.daemon.still_alive_after([process_id], GONE_SECONDS)


def wait_for_outcome(scene: Scene, session_id: str) -> None:
    def settled() -> bool:
        runs = scene.quiet("GET", f"/api/session/{session_id}/runs")["runs"]
        return bool(runs) and runs[0]["outcome"] is not None and not runs[0]["running"]

    wait_for(settled, "the run has an outcome", seconds=GONE_SECONDS)


def delegate_child(scene: Scene) -> None:
    session_id, record = scene.create("claude")
    text = scene.call_line("delegate", {"task": "say hello"})
    scene.http("turn that delegates", "POST", f"/api/session/{session_id}/turn", {"text": text})
    children = scene.http("children listed", "GET", f"/api/session/{session_id}/children")
    child = children["children"][0]["session_id"]
    scene.http("child read", "GET", f"/api/session/{child}")
    scene.http("sessions listed", "GET", "/api/session")
    scene.kinds("parent record kinds", record)
    scene.kinds("child record kinds", scene.quiet("GET", f"/api/session/{child}")["record"])
    scene.http("parent ended", "POST", f"/api/session/{session_id}/end", {})
    scene.http("child read after the parent's end", "GET", f"/api/session/{child}")


def held_run(scene: Scene) -> None:
    session_id, record = scene.create("claude")
    base = f"/api/session/{session_id}"
    work = started_work(scene, session_id, "held")
    scene.http("tasks listed", "GET", f"{base}/tasks")
    runs = scene.http("runs listed", "GET", f"{base}/runs")
    task, run = work["task"]["task_id"], runs["runs"][0]["run_id"]
    scene.http("task stopped", "POST", f"{base}/tasks/{task}/stop", {})
    scene.note("task process gone", gone(scene, work["task"]["pid"]))
    scene.http("task stopped again", "POST", f"{base}/tasks/{task}/stop", {})
    scene.http("unknown task stopped", "POST", f"{base}/tasks/bg_unknown/stop", {})
    scene.http("run stopped", "POST", f"{base}/runs/{run}/stop", {})
    wait_for_outcome(scene, session_id)
    scene.note("run driver gone", gone(scene, work["driver"]))
    scene.http("runs listed after the stop", "GET", f"{base}/runs")
    scene.http("run stopped again", "POST", f"{base}/runs/{run}/stop", {})
    scene.http("unknown run stopped", "POST", f"{base}/runs/r_unknown/stop", {})
    scene.http("tasks listed after the stops", "GET", f"{base}/tasks")
    scene.kinds("record kinds", record)


def held_run_ended(scene: Scene) -> None:
    session_id, record = scene.create("claude")
    work = started_work(scene, session_id, "ended")
    scene.http("ended with work held", "POST", f"/api/session/{session_id}/end", {})
    scene.note("task process gone", gone(scene, work["task"]["pid"]))
    scene.note("run driver gone", gone(scene, work["driver"]))
    wait_for_outcome(scene, session_id)
    scene.http("tasks listed after the end", "GET", f"/api/session/{session_id}/tasks")
    scene.http("runs listed after the end", "GET", f"/api/session/{session_id}/runs")
    scene.kinds("record kinds", record)


def held_run_deleted(scene: Scene) -> None:
    session_id, record = scene.create("claude")
    work = started_work(scene, session_id, "deleted")
    scene.http("deleted with work held", "DELETE", f"/api/session/{session_id}")
    scene.note("task process gone", gone(scene, work["task"]["pid"]))
    scene.note("run driver gone", gone(scene, work["driver"]))
    scene.http("tasks listed after the delete", "GET", f"/api/session/{session_id}/tasks")
    scene.note("record folder after the delete", Path(record).exists())


def tree_of_delegates(scene: Scene) -> tuple[str, list[str]]:
    session_id, _ = scene.create("claude")
    inner = scene.call_line("delegate", {"task": "grandchild"})
    scene.http(
        "turn that delegates twice",
        "POST",
        f"/api/session/{session_id}/turn",
        {"text": scene.call_line("delegate", {"task": inner})},
    )
    children = scene.http("children listed", "GET", f"/api/session/{session_id}/children")[
        "children"
    ]
    grandchildren = []
    for child in children:
        listed = scene.quiet("GET", f"/api/session/{child['session_id']}/children")["children"]
        grandchildren += [grandchild["session_id"] for grandchild in listed]
    scene.note("tree shape", {"children": len(children), "grandchildren": len(grandchildren)})
    return session_id, [child["session_id"] for child in children] + grandchildren


def tree_ended(scene: Scene) -> None:
    session_id, descendants = tree_of_delegates(scene)
    scene.http("parent ended", "POST", f"/api/session/{session_id}/end", {})
    for number, node in enumerate([session_id, *descendants]):
        scene.http(f"node {number} read", "GET", f"/api/session/{node}")
        scene.kinds(
            f"node {number} record kinds", scene.quiet("GET", f"/api/session/{node}")["record"]
        )


def tree_deleted(scene: Scene) -> None:
    session_id, descendants = tree_of_delegates(scene)
    scene.http("parent deleted", "DELETE", f"/api/session/{session_id}")
    for number, node in enumerate([session_id, *descendants]):
        scene.http(f"node {number} read", "GET", f"/api/session/{node}")
    scene.http("sessions listed", "GET", "/api/session")


def interrupted_turn(scene: Scene, label: str, session_id: str, text: str, query: str) -> None:
    thread, answers = scene.turn_in_background(session_id, text)
    scene.wait_for_status(session_id, "running")
    wait_for(
        lambda: scene.daemon.stand_in_ids("step") or "deterministic" in label, "a step started"
    )
    time.sleep(0.5)
    scene.http(label, "POST", f"/api/session/{session_id}/interrupt{query}", {}, timeout=90)
    thread.join(60)
    scene.note(
        f"{label}: the turn's answer", {"still_running": thread.is_alive(), "answer": answers}
    )
    scene.kinds(
        f"{label}: record kinds", scene.quiet("GET", f"/api/session/{session_id}")["record"]
    )


def interrupts(scene: Scene) -> None:
    for tier in ("hard", "soft"):
        session_id, _ = scene.create("claude")
        interrupted_turn(
            scene,
            f"{tier} interrupt of a model step",
            session_id,
            "SLOW 40",
            f"?tier={tier}&max_wait_ms=5000",
        )
    session_id, _ = scene.create("claude")
    interrupted_turn(
        scene, "interrupt with a wait of zero", session_id, "SLOW 40", "?max_wait_ms=0"
    )
    session_id, _ = scene.create("deterministic")
    scene.http("interrupt of a session at rest", "POST", f"/api/session/{session_id}/interrupt", {})
    scene.http("interrupt of an unknown session", "POST", "/api/session/s_unknown/interrupt", {})
    scene.http(
        "interrupt with a bad wait",
        "POST",
        f"/api/session/{session_id}/interrupt?max_wait_ms=abc",
        {},
    )
    scene.http(
        "interrupt with a bad tier", "POST", f"/api/session/{session_id}/interrupt?tier=medium", {}
    )
