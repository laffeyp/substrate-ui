# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What a create answers to a body it cannot take, text by text, and that it makes no session."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from support.serving import call, serving

import server

BAD_TRANSCRIPT = (
    'continue_from must be {"tool": "claude_code", "path": <a Claude Code session file>}'
)
NO_SYSTEM_FLAG = (
    "driver_params.cache_layout needs a driver with a system channel flag; 'deterministic' has none"
)


@pytest.fixture
def base(app: server.App) -> Iterator[str]:
    with serving(app) as url:
        yield url


@pytest.mark.parametrize(
    ("body", "refusal"),
    [
        (
            {"isolate": True, "workspace_shape": "worktree", "workspace": "here"},
            "isolate=true and workspace_shape='worktree' are mutually exclusive; pick one",
        ),
        (
            {"workspace": "here", "tools": 5},
            "workspace must be an absolute path (or start with ~), got 'here'",
        ),
        ({"tools": "bash"}, "tools must be a list of strings; got str"),
        ({"tools": ["bash", 5]}, "tools must be non-empty strings; offending element: 5"),
        (
            {"tools": [""], "driver_params": 5},
            "tools must be non-empty strings; offending element: ''",
        ),
        ({"driver_params": 5}, "driver_params must be an object or absent; got int"),
        ({"driver_params": {"cache_layout": True}, "length": 5}, NO_SYSTEM_FLAG),
        ({"driver_params": {"speed": 1}, "length": 5}, "length must be a string or null; got int"),
        ({"tone": ["warm"]}, "tone must be a string or null; got list"),
        ({"handoff": 1, "continue_from": 5}, "handoff must be a string or null; got int"),
        ({"length": "endless"}, "length must be one of ['terse', 'normal', 'full']; got 'endless'"),
        ({"continue_from": "x"}, BAD_TRANSCRIPT),
        ({"continue_from": {"tool": "codex", "path": "x"}}, BAD_TRANSCRIPT),
        ({"continue_from": {"tool": "claude_code"}, "make_repository": 5}, BAD_TRANSCRIPT),
        ({"make_repository": "yes"}, "make_repository must be a bool; got str"),
    ],
)
def test_a_create_names_what_it_cannot_take(
    app: server.App, base: str, body: dict[str, Any], refusal: str
) -> None:
    assert call("POST", f"{base}/api/session", body) == (400, {"error": refusal})
    assert app.sessions.catalog.list_all() == []


def test_a_create_names_a_folder_it_cannot_make(base: str, tmp_path: Path) -> None:
    (tmp_path / "file").write_text("taken")
    workspace = str(tmp_path / "file")
    status, answer = call("POST", f"{base}/api/session", {"workspace": workspace, "role": "../x"})
    assert status == 400
    assert answer["error"].startswith(f"workspace {workspace!r} is not creatable: ")


def test_a_create_names_a_role_and_a_transcript_it_cannot_read(base: str, tmp_path: Path) -> None:
    status, answer = call("POST", f"{base}/api/session", {"role": "../x", "tools": 5})
    assert status == 400 and answer["error"].startswith("role '../x': ")
    absent = {"tool": "claude_code", "path": str(tmp_path / "absent.jsonl")}
    status, answer = call("POST", f"{base}/api/session", {"continue_from": absent})
    assert status == 400 and answer["error"].startswith("continue_from: ")


def test_a_session_whose_settings_are_refused_is_taken_back(app: server.App, base: str) -> None:
    body = {"name": "kept", "driver_params": {"think": 1}}
    refusal = "driver_params: driver_params.think must be a bool; got int"
    assert call("POST", f"{base}/api/session", body) == (400, {"error": refusal})
    assert app.sessions.catalog.list_all() == []
    assert call("POST", f"{base}/api/session", {"name": "kept"})[0] == 200
