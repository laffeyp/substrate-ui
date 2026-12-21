# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Which route function each path reaches through the handler, by each method of HTTP it answers.

Every route function, and the handler's `error`, `json`, `fault` and `_static`, is replaced by a
recorder; each case sends one path through the dispatch and asserts the one call it recorded, with
the arguments after the handler. The cases include the paths where a branch's condition and a
regex differ."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest

import backend.handler as handler_module
from backend.handler import Handler

ROUTE_NAMES = (
    "agent_turn",
    "assay_get",
    "assays_list",
    "bundles_list",
    "child_name_get",
    "cli_logout_endpoint",
    "cli_pty_close_endpoint",
    "cli_pty_start_endpoint",
    "cli_pty_stdin_endpoint",
    "cli_pty_stream_endpoint",
    "cli_status_endpoint",
    "models_endpoint",
    "record_events_by_path",
    "record_get",
    "records_diff",
    "records_list",
    "runs_clear",
    "session_bytes",
    "session_by_name",
    "session_children",
    "session_create",
    "session_delete",
    "session_diff",
    "session_end",
    "session_events",
    "session_file_write",
    "session_file_written",
    "session_files",
    "session_files_list",
    "session_files_watch",
    "session_find_names",
    "session_get",
    "session_interrupt",
    "session_language",
    "session_lines",
    "session_list",
    "session_mcp",
    "session_patch_and_report",
    "session_run_stop",
    "session_runs",
    "session_search",
    "session_search_posted",
    "session_search_replace",
    "session_task_stop",
    "session_tasks",
    "session_turn",
    "sessions_by_workspace",
    "topology_run",
    "topology_status",
    "workspace_add",
    "workspaces_list",
    "worktree_diff_get",
)
METHOD_NAMES = ("error", "json", "fault", "_static")


def _qs(**fields: str) -> dict[str, list[str]]:
    return {k: [v] for k, v in fields.items()}


GET_CASES: list[tuple[str, tuple[str, tuple[Any, ...]]]] = [
    ("/api/session", ("session_list", ())),
    ("/api/applications", ("json", (["wire:spec-x"],))),
    ("/api/topology/t/status?run_id=r1", ("topology_status", ("t", "r1"))),
    (
        "/api/topology/t/status",
        ("error", (400, "missing required query param `run_id`")),
    ),
    ("/api/session/by-name/a%20b", ("session_by_name", ("a b",))),
    ("/api/session/by-name/a%2520b", ("session_by_name", ("a b",))),
    ("/api/session/s1", ("session_get", ("s1",))),
    ("/api/session/turn", ("session_get", ("turn",))),
    ("/api/session/x/y", ("_static", ("/api/session/x/y",))),
    ("/api/session/s1/language", ("session_language", ("s1",))),
    ("/api/session/s1/children", ("session_children", ("s1",))),
    ("/api/session/s1/runs", ("session_runs", ("s1",))),
    ("/api/session/s1/files/watch", ("session_files_watch", ("s1",))),
    ("/api/session/s1/diff?base=main", ("session_diff", ("s1", _qs(base="main")))),
    ("/api/session/s1/files/list", ("session_files_list", ("s1",))),
    ("/api/session/s1/files/find?q=a", ("session_find_names", ("s1", _qs(q="a")))),
    ("/api/session/s1/search?q=a", ("session_search", ("s1", _qs(q="a")))),
    ("/api/session/s1/bytes?offset=2", ("session_bytes", ("s1", _qs(offset="2")))),
    ("/api/session/s1/lines?start=3", ("session_lines", ("s1", _qs(start="3")))),
    ("/api/session/s1/files?path=d", ("session_files", ("s1", "files", _qs(path="d")))),
    ("/api/session/s1/file?path=f", ("session_files", ("s1", "file", _qs(path="f")))),
    ("/api/session/s1/tasks", ("session_tasks", ("s1",))),
    ("/api/session/s1/events", ("session_events", ("s1", -1))),
    ("/api/session/s1/events?since_seq=5", ("session_events", ("s1", 5))),
    ("/api/session//events", ("session_events", ("", -1))),
    (
        "/api/session/s/events?since_seq=x",
        ("error", (400, "since_seq must be an integer, got 'x'")),
    ),
    ("/api/records", ("records_list", ())),
    (
        "/api/records/by-path/events?path=/p&since_seq=3",
        ("record_events_by_path", ("/p", 3)),
    ),
    ("/api/records/by-path/events?path=/p", ("record_events_by_path", ("/p", -1))),
    (
        "/api/records/by-path/events",
        ("error", (400, "path query param required")),
    ),
    (
        "/api/records/by-path/events?path=/p&since_seq=x",
        ("error", (400, "since_seq must be an integer, got 'x'")),
    ),
    ("/api/bundles", ("bundles_list", ())),
    ("/api/models", ("models_endpoint", ())),
    ("/api/cli/claude/status", ("cli_status_endpoint", ("claude",))),
    ("/api/cli/x/pty/stream/abc/status", ("cli_status_endpoint", ("x/pty/stream/abc",))),
    ("/api/cli/claude/pty/stream/abc", ("cli_pty_stream_endpoint", ("claude", "abc"))),
    ("/api/cli/a/pty/stream/b/c", ("cli_pty_stream_endpoint", ("a", "b/c"))),
    ("/api/workspaces", ("workspaces_list", ())),
    ("/api/sessions/by-workspace", ("sessions_by_workspace", ())),
    ("/api/worktree_diff", ("worktree_diff_get", ())),
    ("/api/assays", ("assays_list", ())),
    ("/api/assay/a%20b", ("assay_get", ("a b",))),
    ("/api/diff?a=1", ("records_diff", (_qs(a="1"),))),
    ("/api/resolve_child", ("child_name_get", ())),
    ("/api/records/r1/x", ("record_get", ("r1/x",))),
    ("/api/nope", ("_static", ("/api/nope",))),
    ("/index.html", ("_static", ("/index.html",))),
]

POST_CASES: list[tuple[str, tuple[str, tuple[Any, ...]]]] = [
    ("/api/session", ("session_create", ())),
    ("/api/session/s1/runs/r1/stop", ("session_run_stop", ("s1", "r1"))),
    ("/api/session/s1/tasks/t1/stop", ("session_task_stop", ("s1", "t1"))),
    ("/api/session/s1/turn", ("session_turn", ("s1",))),
    ("/api/session/turn", ("session_turn", ("",))),
    ("/api/session//end", ("session_end", ("",))),
    ("/api/session/s1/end", ("session_end", ("s1",))),
    ("/api/session/s1/interrupt", ("session_interrupt", ("s1",))),
    ("/api/session/a/b/interrupt", ("session_interrupt", ("a/b",))),
    ("/api/session/s1/file/written", ("session_file_written", ("s1",))),
    ("/api/session/s1/search", ("session_search_posted", ("s1",))),
    ("/api/session/s1/search/replace", ("session_search_replace", ("s1",))),
    ("/api/session/s1/mcp", ("session_mcp", ("s1",))),
    ("/api/topology/t/run", ("topology_run", ("t",))),
    ("/api/agent?a=1", ("agent_turn", (_qs(a="1"),))),
    ("/api/runs/clear", ("runs_clear", ())),
    ("/api/workspaces", ("workspace_add", ())),
    ("/api/cli/c/pty/start", ("cli_pty_start_endpoint", ("c",))),
    ("/api/cli/c/pty/stdin/s", ("cli_pty_stdin_endpoint", ("c", "s"))),
    ("/api/cli/a/pty/stdin/b/c", ("cli_pty_stdin_endpoint", ("a", "b/c"))),
    ("/api/cli/c/pty/close/s", ("cli_pty_close_endpoint", ("c", "s"))),
    ("/api/cli/c/logout", ("cli_logout_endpoint", ("c",))),
    ("/api/nope", ("error", (404, "no control endpoint '/api/nope'"))),
]

OTHER_CASES: list[tuple[str, str, tuple[str, tuple[Any, ...]]]] = [
    ("PUT", "/api/session/s1/file?path=f", ("session_file_write", ("s1", _qs(path="f")))),
    ("PUT", "/api/session/s1", ("error", (404, "no put endpoint '/api/session/s1'"))),
    ("PATCH", "/api/session/s1", ("session_patch_and_report", ("s1",))),
    ("PATCH", "/api/session/", ("error", (404, "no patch endpoint '/api/session/'"))),
    ("PATCH", "/api/session/a/b", ("error", (404, "no patch endpoint '/api/session/a/b'"))),
    ("PATCH", "/api/nope", ("error", (404, "no patch endpoint '/api/nope'"))),
    ("DELETE", "/api/session/s1", ("session_delete", ("s1",))),
    ("DELETE", "/api/session/", ("error", (404, "no delete endpoint '/api/session/'"))),
    ("DELETE", "/api/session/a%2Fb", ("error", (404, "no delete endpoint '/api/session/a/b'"))),
]


def _dispatch(
    monkeypatch: pytest.MonkeyPatch, command: str, target: str
) -> list[tuple[str, tuple[Any, ...]]]:
    calls: list[tuple[str, tuple[Any, ...]]] = []

    def recorder(name: str) -> Any:
        def record(*args: object) -> None:
            calls.append((name, args[1:]))

        return record

    for name in ROUTE_NAMES:
        monkeypatch.setattr(handler_module, name, recorder(name))
    for name in METHOD_NAMES:
        monkeypatch.setattr(Handler, name, recorder(name))
    monkeypatch.setattr(handler_module, "spec_to_wire", lambda spec: f"wire:{spec}")
    monkeypatch.setattr(
        Handler, "app", SimpleNamespace(applications=SimpleNamespace(specs=lambda: {"x": "spec-x"}))
    )
    monkeypatch.setattr(Handler, "_refuse_foreign_host", lambda self: False)
    h = Handler.__new__(Handler)
    h.path = target
    h.command = command
    getattr(h, f"do_{command}")()
    return calls


@pytest.mark.parametrize(("target", "expected"), GET_CASES)
def test_get_reaches_its_route(
    monkeypatch: pytest.MonkeyPatch, target: str, expected: tuple[str, tuple[Any, ...]]
) -> None:
    assert _dispatch(monkeypatch, "GET", target) == [expected]


@pytest.mark.parametrize(("target", "expected"), POST_CASES)
def test_post_reaches_its_route(
    monkeypatch: pytest.MonkeyPatch, target: str, expected: tuple[str, tuple[Any, ...]]
) -> None:
    assert _dispatch(monkeypatch, "POST", target) == [expected]


@pytest.mark.parametrize(("command", "target", "expected"), OTHER_CASES)
def test_put_patch_and_delete_reach_their_routes(
    monkeypatch: pytest.MonkeyPatch,
    command: str,
    target: str,
    expected: tuple[str, tuple[Any, ...]],
) -> None:
    assert _dispatch(monkeypatch, command, target) == [expected]
