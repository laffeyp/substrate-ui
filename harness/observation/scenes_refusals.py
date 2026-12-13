# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""One scene that makes a request each area of the daemon refuses, and notes the refusal."""

from __future__ import annotations

from typing import Any

from scene import Scene

UNKNOWN = "/api/session/s_unknown"
REFUSED_REQUESTS: tuple[tuple[str, str, str, dict[str, Any] | None], ...] = (
    ("turn", "POST", f"{UNKNOWN}/turn", {"text": "hello"}),
    ("turn without text", "POST", "/api/session/{session}/turn", {}),
    ("files", "GET", f"{UNKNOWN}/files/list", None),
    ("file", "GET", "/api/session/{session}/file?path=missing.txt", None),
    ("lines", "GET", "/api/session/{session}/lines", None),
    ("children", "GET", f"{UNKNOWN}/children", None),
    ("language", "GET", f"{UNKNOWN}/language", None),
    ("mcp", "POST", f"{UNKNOWN}/mcp", {"jsonrpc": "2.0", "id": 1, "method": "initialize"}),
    ("runs", "GET", f"{UNKNOWN}/runs", None),
    ("tasks", "GET", f"{UNKNOWN}/tasks", None),
    ("session", "GET", UNKNOWN, None),
    (
        "session create",
        "POST",
        "/api/session",
        {
            "driver": "deterministic",
            "continue_from": {"tool": "claude_code", "path": "/no/such/file"},
        },
    ),
    ("workspace", "POST", "/api/workspaces", {}),
    ("cli", "POST", "/api/cli/no_such_cli/logout", {}),
    ("records", "GET", "/api/records/no_such_record", None),
    ("record events", "GET", "/api/records/by-path/events", None),
    ("assays", "GET", "/api/assay/no_such_assay", None),
    ("topology", "POST", "/api/topology/no_such_topology/run", {"inputs": {}}),
    ("topology status", "GET", "/api/topology/best_of_n_verified/status?run_id=r_unknown", None),
    ("models", "POST", "/api/models", {}),
    ("bundles", "POST", "/api/bundles", {}),
    ("agent", "GET", "/api/agent", None),
    ("diff", "GET", "/api/diff", None),
    ("resolve child", "PUT", "/api/resolve_child", {}),
    ("unrouted", "GET", "/api/no_such_route", None),
    ("not an api path", "GET", "/no_such_page", None),
)


def refusals(scene: Scene) -> None:
    session_id, _ = scene.create("deterministic")
    for label, method, path, body in REFUSED_REQUESTS:
        scene.http(f"refused: {label}", method, path.replace("{session}", session_id), body)
