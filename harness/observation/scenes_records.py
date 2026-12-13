# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Scenes that read a record: each of its views, explain, diff and resolve_child, and the two event
streams of a session, by id and by path, read past an earlier end."""

from __future__ import annotations

from scene import Scene
from scenes_runs import application_inputs

VIEWS = ("events", "run_graph", "topology_graph", "summary", "narrate", "narrate_full", "io")
RUN = "/api/topology/best_of_n_verified/run"
STREAM_SECONDS = 20


def record_views(scene: Scene) -> None:
    runs = [
        scene.http(
            f"run {number}", "POST", RUN, {"inputs": application_inputs(), "await_completion": True}
        )
        for number in (1, 2)
    ]
    names = [run["run_id"] for run in runs]
    scene.http("records listed", "GET", "/api/records", sorted_by="name")
    whole = scene.http("record read whole", "GET", f"/api/records/{names[0]}")
    for view in VIEWS:
        scene.http(f"view {view}", "GET", f"/api/records/{names[0]}/{view}")
    producer = next(
        event["producer"]["instance"] for event in whole["events"] if event.get("producer")
    )
    scene.http("explain a producer", "GET", f"/api/records/{names[0]}/explain/{producer}")
    scene.http("explain an unknown producer", "GET", f"/api/records/{names[0]}/explain/nothing")
    scene.http("unknown view", "GET", f"/api/records/{names[0]}/nothing")
    scene.http("unknown record", "GET", "/api/records/nothing")
    scene.http("diff of a record with itself", "GET", f"/api/diff?a={names[0]}&b={names[0]}")
    scene.http("diff of two runs", "GET", f"/api/diff?a={names[0]}&b={names[1]}")
    scene.http("diff with an unknown record", "GET", f"/api/diff?a={names[0]}&b=nothing")
    scene.http(
        "resolve_child of a record's folder",
        "GET",
        f"/api/resolve_child?path={runs[0]['record_root']}",
    )
    scene.http(
        "resolve_child of another folder", "GET", f"/api/resolve_child?path={scene.daemon.root}"
    )
    scene.http("resolve_child without a path", "GET", "/api/resolve_child")


def event_streams(scene: Scene) -> None:
    session_id, record = scene.create("deterministic")
    base = f"/api/session/{session_id}"
    by_path = f"/api/records/by-path/events?path={record}"
    scene.http("first turn", "POST", f"{base}/turn", {"text": "one"})
    first_end = scene.http("first end", "POST", f"{base}/end", {})
    scene.http("events by id", "GET", f"{base}/events", timeout=STREAM_SECONDS)
    scene.http(
        "events by id since a seq", "GET", f"{base}/events?since_seq=10", timeout=STREAM_SECONDS
    )
    scene.http("events by path", "GET", by_path, timeout=STREAM_SECONDS)
    scene.http(
        "events by path since a seq", "GET", f"{by_path}&since_seq=10", timeout=STREAM_SECONDS
    )
    scene.http("turn after the end", "POST", f"{base}/turn", {"text": "two"})
    scene.http("second end", "POST", f"{base}/end", {})
    since = first_end["final_seq"] - 1
    scene.http(
        "events by id past the earlier end",
        "GET",
        f"{base}/events?since_seq={since}",
        timeout=STREAM_SECONDS,
    )
    scene.http(
        "events by path past the earlier end",
        "GET",
        f"{by_path}&since_seq={since}",
        timeout=STREAM_SECONDS,
    )
    scene.http("events by id with a bad seq", "GET", f"{base}/events?since_seq=x")
    scene.http("events by path with a bad seq", "GET", f"{by_path}&since_seq=x")
    scene.http("events of an unknown session", "GET", "/api/session/s_unknown/events")
    scene.http("events of an unknown path", "GET", "/api/records/by-path/events?path=/nowhere")
    scene.http(
        "events of a path outside the record roots",
        "GET",
        f"/api/records/by-path/events?path={scene.daemon.root}",
    )
    scene.kinds("record kinds", record)
