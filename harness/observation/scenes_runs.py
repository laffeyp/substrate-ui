# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Scenes of runs started outside a session: an application run awaited and one in the background
then cleared, and a pair."""

from __future__ import annotations

import time
from typing import Any

from scene import Scene

FINISHED = ("finalised", "failed")
POLL_SECONDS = 60


def application_inputs() -> dict[str, Any]:
    return {
        "task": "double 3",
        "drafter_model": "deterministic",
        "verify_model": "deterministic",
        "n": 2,
        "max_rounds": 1,
    }


def wait_for_finish(scene: Scene, run_id: str) -> dict[str, Any]:
    end = time.monotonic() + POLL_SECONDS
    status: dict[str, Any] = {}
    while time.monotonic() < end:
        status = scene.quiet("GET", f"/api/topology/best_of_n_verified/status?run_id={run_id}")
        if status.get("status") in FINISHED:
            break
        time.sleep(0.2)
    return status


def application_runs(scene: Scene) -> None:
    scene.http("applications listed", "GET", "/api/applications")
    awaited = scene.http(
        "run awaited",
        "POST",
        "/api/topology/best_of_n_verified/run",
        {"inputs": application_inputs(), "await_completion": True},
        timeout=180,
    )
    background = scene.http(
        "run in the background",
        "POST",
        "/api/topology/best_of_n_verified/run",
        {"inputs": application_inputs(), "await_completion": False},
    )
    scene.note(
        "background run's status once finished", wait_for_finish(scene, background["run_id"])
    )
    scene.http(
        "awaited run's status",
        "GET",
        f"/api/topology/best_of_n_verified/status?run_id={awaited['run_id']}",
    )
    scene.http("records listed", "GET", "/api/records", sorted_by="name")
    scene.http("runs cleared", "POST", "/api/runs/clear", {})
    scene.http("records listed after the clear", "GET", "/api/records", sorted_by="name")
    scene.http("runs cleared again", "POST", "/api/runs/clear", {})


def pair(scene: Scene) -> None:
    inputs = {
        "builder_driver_model": "deterministic",
        "reviewer_driver_model": "deterministic",
        "workspace": str(scene.daemon.root / "pair-workspace"),
    }
    answer = scene.http(
        "pair run", "POST", "/api/topology/pair_coding/run", {"inputs": inputs}, timeout=180
    )
    scene.http("sessions listed", "GET", "/api/session")
    for member in ("builder", "reviewer"):
        scene.http(f"{member} read", "GET", f"/api/session/{answer[member + '_session_id']}")
        scene.kinds(f"{member} record kinds", answer[member + "_record"])
