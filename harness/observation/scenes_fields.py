# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Scenes of every field a session can be given: a create with all of them, a PATCH of each, and
one create and one PATCH refused for each."""

from __future__ import annotations

import json
from typing import Any

from scene import Scene

SESSIONS = "/api/session"
WRONG_TYPE = 5
CREATE_FIELDS: dict[str, Any] = {
    "driver": "deterministic",
    "name": "every-field",
    "seed_text": "a seed",
    "bundle": "standard",
    "role": "default",
    "tools": ["bash", "read_file"],
    "driver_params": {"script": []},
    "length": "terse",
    "tone": "dry",
    "handoff": "rare",
    "make_repository": False,
}
REFUSED_CREATES: dict[str, Any] = {
    "workspace": {"workspace": "relative/path"},
    "isolate with worktree": {"isolate": True, "workspace_shape": "worktree"},
    "role": {"role": "no_such_role"},
    "tools not a list": {"tools": "bash"},
    "tools with an empty name": {"tools": [""]},
    "driver_params not an object": {"driver_params": "x"},
    "driver_params cache_layout": {"driver_params": {"cache_layout": "x"}},
    "length": {"length": WRONG_TYPE},
    "tone": {"tone": WRONG_TYPE},
    "handoff": {"handoff": WRONG_TYPE},
    "continue_from": {"continue_from": "x"},
    "continue_from file": {"continue_from": {"tool": "claude_code", "path": "/no/such/file"}},
    "make_repository": {"make_repository": "yes"},
}
PATCHES: tuple[tuple[str, dict[str, Any]], ...] = (
    ("driver", {"driver": "deterministic"}),
    ("name", {"name": "renamed"}),
    ("tools", {"tools": ["bash"]}),
    ("per_turn", {"per_turn": "be brief"}),
    ("bundle", {"bundle": "standard"}),
    ("guidance", {"guidance": "auto"}),
    ("language", {"language": False}),
    ("driver_params", {"driver_params": {"script": []}}),
    ("length", {"length": "full"}),
    ("tone", {"tone": "blunt"}),
    ("handoff", {"handoff": "eager"}),
)
REFUSED_PATCHES: tuple[tuple[str, dict[str, Any]], ...] = (
    ("driver", {"driver": ""}),
    ("name", {"name": ""}),
    ("tools", {"tools": "bash"}),
    ("per_turn", {"per_turn": WRONG_TYPE}),
    ("bundle", {"bundle": WRONG_TYPE}),
    ("bundle unknown", {"bundle": "no_such_bundle"}),
    ("guidance", {"guidance": "no_such_level"}),
    ("language", {"language": "yes"}),
    ("driver_params", {"driver_params": "x"}),
    ("length", {"length": WRONG_TYPE}),
    ("tone", {"tone": WRONG_TYPE}),
    ("handoff", {"handoff": WRONG_TYPE}),
    ("workspace", {"workspace": "/elsewhere"}),
    ("unknown field", {"nothing": 1}),
    ("no field", {}),
)


def transcript(scene: Scene) -> str:
    path = scene.daemon.root / "continued.jsonl"
    lines = [
        {"type": "user", "message": {"role": "user", "content": "earlier question"}},
        {
            "type": "assistant",
            "message": {
                "role": "assistant",
                "content": [{"type": "text", "text": "earlier answer"}],
            },
        },
    ]
    path.write_text("\n".join(json.dumps(line) for line in lines) + "\n")
    return str(path)


def create_with_every_field(scene: Scene) -> None:
    body = {**CREATE_FIELDS, "workspace": str(scene.repository()), "workspace_shape": "flat"}
    body["continue_from"] = {"tool": "claude_code", "path": transcript(scene)}
    created = scene.http("create with every field", "POST", SESSIONS, body)
    scene.http("created session read", "GET", f"{SESSIONS}/{created['session_id']}")
    scene.http("created session by name", "GET", "/api/session/by-name/every-field")
    scene.http(
        "turn on the created session",
        "POST",
        f"{SESSIONS}/{created['session_id']}/turn",
        {"text": "hello"},
    )
    scene.kinds("created session record kinds", created["record"])
    scene.http(
        "create with a second name", "POST", SESSIONS, {**CREATE_FIELDS, "make_repository": False}
    )
    scene.http("create isolated", "POST", SESSIONS, {"isolate": True})
    scene.http(
        "create in a worktree",
        "POST",
        SESSIONS,
        {"workspace": str(scene.repository()), "workspace_shape": "worktree"},
    )
    scene.http(
        "create with guidance by default", "POST", SESSIONS, {"workspace": str(scene.repository())}
    )
    scene.http(
        "create with no bundle",
        "POST",
        SESSIONS,
        {"workspace": str(scene.repository()), "bundle": None},
    )


def refused_creates(scene: Scene) -> None:
    for label, body in REFUSED_CREATES.items():
        scene.http(f"create refused: {label}", "POST", SESSIONS, body)
    scene.http("create refused: not an object", "POST", SESSIONS, ["x"])  # type: ignore[arg-type]


def patches(scene: Scene) -> None:
    session_id, _ = scene.create("deterministic")
    base = f"{SESSIONS}/{session_id}"
    for label, body in PATCHES:
        scene.http(f"patch {label}", "PATCH", base, body)
    scene.http(
        "patch every control at once",
        "PATCH",
        base,
        {"length": None, "tone": None, "handoff": None},
    )
    scene.http("session read after the patches", "GET", base)
    other, _ = scene.create("deterministic", name="taken")
    scene.http("patch a name another session holds", "PATCH", base, {"name": "taken"})
    scene.http("patch of an unknown session", "PATCH", f"{SESSIONS}/s_unknown", {"name": "x"})
    for label, body in REFUSED_PATCHES:
        scene.http(f"patch refused: {label}", "PATCH", base, body)
    scene.http("session read after the refusals", "GET", f"{SESSIONS}/{other}")
    scene.http("turn after the patches", "POST", f"{base}/turn", {"text": "hello"})
    scene.kinds("record kinds", scene.quiet("GET", base)["record"])


def every_field(scene: Scene) -> None:
    create_with_every_field(scene)
    refused_creates(scene)
    patches(scene)
