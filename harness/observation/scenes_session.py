# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Scenes of a session's own life: opened, taken through turns and settings, read, ended,
deleted."""

from __future__ import annotations

from support.damaged_record import damage_middle_line
from scene import Scene


def session_life(scene: Scene) -> None:
    session_id, record = scene.create("deterministic")
    base = f"/api/session/{session_id}"
    scene.http("session read", "GET", base)
    scene.http("settings changed", "PATCH", base, {"per_turn": "be brief", "name": "observed"})
    scene.http("setting refused", "PATCH", base, {"nothing_like_it": 1})
    scene.http("first turn", "POST", f"{base}/turn", {"text": "hello"})
    scene.http("second turn", "POST", f"{base}/turn", {"text": "and again"})
    scene.http("session read after turns", "GET", base)
    scene.http("sessions listed", "GET", "/api/session")
    scene.http("session by name", "GET", "/api/session/by-name/observed")
    scene.http("records listed", "GET", "/api/records")
    scene.http("language view", "GET", f"{base}/language")
    scene.http("runs listed", "GET", f"{base}/runs")
    scene.http("tasks listed", "GET", f"{base}/tasks")
    scene.http("children listed", "GET", f"{base}/children")
    scene.http("files listed", "GET", f"{base}/files/list")
    scene.kinds("record kinds before the end", record)
    scene.http("ended", "POST", f"{base}/end", {})
    scene.http("session read after the end", "GET", base)
    scene.http("turn after the end", "POST", f"{base}/turn", {"text": "too late"})
    scene.http("ended again", "POST", f"{base}/end", {})
    scene.kinds("record kinds after the end", record)
    scene.http("record events read", "GET", f"/api/records/by-path/events?path={record}")
    scene.http(
        "record events read since a seq",
        "GET",
        f"/api/records/by-path/events?path={record}&since_seq=3",
    )
    scene.http("sessions listed after the end", "GET", "/api/session")


def session_deleted(scene: Scene) -> None:
    session_id, record = scene.create("deterministic")
    scene.http("turn", "POST", f"/api/session/{session_id}/turn", {"text": "hello"})
    scene.http("deleted", "DELETE", f"/api/session/{session_id}")
    scene.http("session read after the delete", "GET", f"/api/session/{session_id}")
    scene.http("deleted again", "DELETE", f"/api/session/{session_id}")
    scene.http("sessions listed", "GET", "/api/session")
    fresh, _ = scene.create("deterministic")
    scene.http("fresh session ended", "POST", f"/api/session/{fresh}/end", {})
    scene.http("fresh session read", "GET", f"/api/session/{fresh}")


def damaged_record(scene: Scene) -> None:
    session_id, record = scene.create("deterministic")
    base = f"/api/session/{session_id}"
    for text in ("one", "two", "three"):
        scene.http(f"turn {text}", "POST", f"{base}/turn", {"text": text})
    hot, line = damage_middle_line(record)
    scene.note("damaged line", {"segment": hot.name, "line": line})
    scene.http("turn after the damage", "POST", f"{base}/turn", {"text": "four"})
    scene.http("session read after the turn", "GET", base)
    scene.http("end after the damage", "POST", f"{base}/end", {})
    scene.http("sessions listed", "GET", "/api/session")
    scene.http("records listed", "GET", "/api/records")
    scene.http("language view", "GET", f"{base}/language")
    scene.http("deleted", "DELETE", base)
    scene.http("session read after the delete", "GET", base)
