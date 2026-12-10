# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What `/diff` answers today; see `tests/_file_routes.py`."""

from __future__ import annotations

from pathlib import Path
from typing import Any


import server
from signals_gen import (
    DiffReadBase,
    Signal,
)
from _serving import call, serving
from fixtures.workspace_builder import (
    CHANGED_FILE,
    build_plain_workspace,
    build_uncommitted_workspace,
    build_workspace_of_repositories,
)

from _file_routes import (
    FILES,
    Daemon,
    traced_events,
    trace_mark,
    trace_records,
    traced_refusals,
    open_session,
)


# ------------------------------------------------------------------ /diff


def test_diff_in_a_repository_with_one_change_names_it_and_its_hunks(daemon: Daemon) -> None:
    mark = trace_mark()
    head = DiffReadBase.HEAD
    assert daemon.get("diff") == (
        200,
        {"base": head, "files": [{"path": CHANGED_FILE, "status": "M"}], "repos": [""]},
    )
    assert daemon.get(f"diff?path={CHANGED_FILE}") == (
        200,
        {
            "base": head,
            "path": CHANGED_FILE,
            "hunks": [
                {
                    "old_start": 2,
                    "old_count": 1,
                    "new_start": 2,
                    "new_count": 1,
                    "lines": ["-    return 1", "+    return 2"],
                }
            ],
        },
    )
    assert daemon.get("diff?path=README.md") == (
        200,
        {"base": head, "path": "README.md", "hunks": []},
    )
    assert daemon.get("diff?path=debug.log") == (
        200,
        {"base": head, "path": "debug.log", "hunks": []},
    ), "an ignored file has no change"
    assert [e for _, e in traced_events(mark, daemon.sid, Signal.DIFF_READ)] == [
        {"base": head, "files": 1},
        {"base": head, "files": 1, "hunks": 1},
        {"base": head, "files": 0, "hunks": 0},
        {"base": head, "files": 0, "hunks": 0},
    ]


def test_diff_marks_a_new_file_added_a_removed_one_deleted_and_reads_the_new_one_as_all_added(
    daemon: Daemon,
) -> None:
    (daemon.ws / "fresh.txt").write_text("new\n")
    (daemon.ws / "README.md").unlink()
    status, out = daemon.get("diff")
    assert status == 200
    assert out["files"] == [
        {"path": "README.md", "status": "D"},
        {"path": "fresh.txt", "status": "A"},
        {"path": CHANGED_FILE, "status": "M"},
    ]
    status, hunks = daemon.get("diff?path=fresh.txt")
    assert (status, hunks["hunks"]) == (
        200,
        [{"old_start": 0, "old_count": 0, "new_start": 1, "new_count": 1, "lines": ["+new"]}],
    )
    assert daemon.get("diff?path=README.md")[1]["hunks"] == [
        {
            "old_start": 1,
            "old_count": 2,
            "new_start": 0,
            "new_count": 0,
            "lines": ["-# Fixture", "-find the needle here"],
        }
    ]


def test_diff_reads_a_hunk_in_the_text_the_editor_shows_when_the_file_is_not_utf_8(
    daemon: Daemon,
) -> None:
    (daemon.ws / "latin.txt").write_bytes(b"caf\xe9!\n")
    status, out = daemon.get("diff?path=latin.txt")
    assert status == 200
    assert out["hunks"] == [
        {
            "old_start": 1,
            "old_count": 1,
            "new_start": 1,
            "new_count": 1,
            "lines": ["-café", "+café!"],
        }
    ]


def test_diff_has_a_base_for_each_shape_of_workspace(app: server.App, tmp_path: Path) -> None:
    uncommitted = build_uncommitted_workspace(tmp_path / "uncommitted")
    plain = build_plain_workspace(tmp_path / "plain")
    several = build_workspace_of_repositories(tmp_path / "several")
    app.install_registry(tmp_path / "sessions")
    with serving(app) as base:
        no_commit = open_session(base, uncommitted)
        loose = open_session(base, plain, make_repository=False)
        repos = open_session(base, several, make_repository=False)
        mark = trace_mark()

        def get(sid: str, rest: str) -> tuple[int, Any]:
            return call("GET", f"{base}/api/session/{sid}/{rest}")

        assert get(no_commit, "diff") == (
            200,
            {"base": DiffReadBase.NO_COMMIT, "files": [], "repos": [""]},
        )
        assert get(no_commit, "diff?path=a.txt") == (
            200,
            {"base": DiffReadBase.NO_COMMIT, "path": "a.txt", "hunks": []},
        )
        assert get(loose, "diff") == (
            200,
            {"base": DiffReadBase.NONE, "files": [], "repos": []},
        )
        assert get(loose, "diff?path=a.txt") == (
            200,
            {"base": DiffReadBase.NONE, "path": "a.txt", "hunks": []},
        )
        assert get(repos, "diff") == (
            200,
            {
                "base": DiffReadBase.REPOSITORIES,
                "files": [{"path": "proj/x.py", "status": "M"}],
                "repos": ["proj"],
            },
        )
        assert get(repos, "diff?path=proj/x.py") == (
            200,
            {
                "base": DiffReadBase.HEAD,
                "path": "proj/x.py",
                "hunks": [
                    {
                        "old_start": 2,
                        "old_count": 1,
                        "new_start": 2,
                        "new_count": 1,
                        "lines": ["-two", "+TWO"],
                    }
                ],
            },
        )
        assert get(repos, "diff?path=loose.txt") == (
            200,
            {"base": DiffReadBase.NONE, "path": "loose.txt", "hunks": []},
        ), "outside every repository nothing is marked"
    assert not (tmp_path / "plain" / ".git").exists()
    assert [(n, p) for n, p in _events_of_any(mark, Signal.DIFF_READ)] == [
        (no_commit, {"base": DiffReadBase.NO_COMMIT, "files": 0}),
        (no_commit, {"base": DiffReadBase.NO_COMMIT, "files": 0, "hunks": 0}),
        (loose, {"base": DiffReadBase.NONE, "files": 0}),
        (loose, {"base": DiffReadBase.NONE, "files": 0, "hunks": 0}),
        (repos, {"base": DiffReadBase.REPOSITORIES, "files": 1, "repositories": 1}),
        (repos, {"base": DiffReadBase.HEAD, "files": 1, "hunks": 1}),
        (repos, {"base": DiffReadBase.NONE, "files": 0, "hunks": 0}),
    ]


def _events_of_any(mark: int, name: str) -> list[tuple[str, dict[str, Any]]]:
    """The tags named `name` since `mark` as (session id, payload less the id), across sessions."""
    out = []
    for rec in trace_records(mark):
        if rec["name"] == name:
            payload = dict(rec["payload"])
            out.append((payload.pop("session_id"), payload))
    return out


def test_diff_refuses_a_path_outside_the_workspace(daemon: Daemon) -> None:
    mark = trace_mark()
    assert daemon.get("diff?path=../outside/secret.txt") == (
        400,
        {"error": "'../outside/secret.txt' resolves outside the workspace"},
    )
    assert daemon.get("diff?path=/etc/passwd") == (
        400,
        {"error": "not a path inside the workspace: '/etc/passwd'"},
    )
    assert traced_refusals(mark) == [(FILES, 400), (FILES, 400)]
    assert traced_events(mark, daemon.sid, Signal.DIFF_READ) == []
