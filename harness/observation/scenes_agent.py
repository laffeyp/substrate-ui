# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The agent route: a turn for a name no session has, the same name again, and its refusals."""

from __future__ import annotations

from urllib.parse import quote

from scene import Scene


def agent_turns(scene: Scene) -> None:
    name = "bridge-observed"
    base = f"/api/agent?session={name}&task={quote('say hello')}"
    first = scene.http("agent turn for a new name", "POST", base)
    scene.names.name_of("session", first["session_id"])
    scene.http("session by name", "GET", f"/api/session/by-name/{name}")
    scene.http("agent turn for the same name", "POST", f"{base}&task={quote('and again')}")
    scene.http("session read", "GET", f"/api/session/{first['session_id']}")
    scene.kinds("record kinds", first["record"])
    scene.http("agent turn without a name", "POST", "/api/agent")
    scene.http(
        "agent turn with a workspace",
        "POST",
        f"/api/agent?session=bridge-other&workspace={scene.repository()}",
    )
    scene.http("agent turn for an ollama tag without a name", "POST", f"{base}&model=ollama")
    scene.http("agent turn for an unknown model", "POST", f"{base}&model=nothing")
    scene.http("agent turn with a bad session name", "POST", "/api/agent?session=a/b")
    scene.http(
        "agent turn with a bad workspace",
        "POST",
        "/api/agent?session=bridge-third&workspace=relative",
    )
    scene.http("session ended", "POST", f"/api/session/{first['session_id']}/end", {})
    scene.http("agent turn after the end", "POST", base)
