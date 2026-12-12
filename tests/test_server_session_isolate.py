# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 223c — `isolate` on POST /api/session (§9c Mode 3)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from _serving import call, serving, scratch_ws  # noqa: E402

import server  # noqa: E402
from daemon.sessions import build  # noqa: E402
from daemon import paths  # noqa: E402


@pytest.fixture
def base(app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[str, Path]:
    _sb = tmp_path
    monkeypatch.setattr(paths, "sessions_base", lambda: _sb)
    app.install_registry(base=tmp_path)
    with serving(app) as base:
        yield base, tmp_path


def _post(url: str, body: dict) -> tuple[int, dict]:
    status, payload = call("POST", url, body, timeout=10)
    return status, payload


def test_isolate_true_creates_isolated_workspace_dir(
    app: server.App, base: tuple[str, Path]
) -> None:
    url, base_path = base
    status, body = _post(
        url + "/api/session",
        {"driver": "deterministic", "isolate": True, "workspace": scratch_ws("anywhere-else")},
    )
    assert status == 200, body
    assert body["workspace_shape"] == "isolate"
    sid = body["session_id"]
    manifest = app.registry.get(sid)
    expected = base_path / sid / "workspace"
    assert Path(manifest.workspace) == expected
    assert expected.is_dir()


def test_isolate_false_preserves_caller_workspace(
    app: server.App, base: tuple[str, Path], tmp_path: Path
) -> None:
    url, _ = base
    caller_ws = tmp_path / "caller"
    caller_ws.mkdir()
    status, body = _post(
        url + "/api/session",
        {"driver": "deterministic", "isolate": False, "workspace": str(caller_ws)},
    )
    assert status == 200, body
    assert body["workspace_shape"] == "flat"
    manifest = app.registry.get(body["session_id"])
    assert Path(manifest.workspace) == caller_ws


def test_isolate_missing_defaults_to_false(base: tuple[str, Path]) -> None:
    url, _ = base
    status, body = _post(url + "/api/session", {"driver": "deterministic"})
    assert status == 200, body
    assert body["workspace_shape"] == "flat"


def test_isolate_write_lands_in_isolated_dir_not_caller_path(
    app: server.App, base: tuple[str, Path], tmp_path: Path
) -> None:
    """Observation half of the dual contract for §9c Mode 3: fire a real
    write_file tool call on the built session tool suite and verify the
    file lands under the isolated workspace, not the caller-supplied
    workspace. The 223c cards asserted only workspace_shape='isolate' —
    a manifest-level claim. This test proves the runtime honors it.

    Sprint 224c: adds the observation the 223c card was missing.
    """
    url, base_path = base
    caller_ws = tmp_path / "caller"
    caller_ws.mkdir()
    status, body = _post(
        url + "/api/session",
        {"driver": "deterministic", "isolate": True, "workspace": str(caller_ws)},
    )
    assert status == 200, body
    sid = body["session_id"]
    manifest = app.registry.get(sid)
    isolated_ws = Path(manifest.workspace)
    assert isolated_ws != caller_ws
    # The tool suite the session would bind — same shape the session
    # topology builds. write_file's `run` takes the `WriteFile`
    # Struct `(path, text)` and returns a status string on success; a failure
    # raises. See Tool.run signature at
    # substrate/src/substrate/tools/tools.py:58.
    session_tools = build._tools_for_manifest(manifest, app.tasks)
    write = session_tools["write_file"]
    write.run(write.args_type("foo.txt", "hi"))
    # The file is under the isolated workspace, NOT the caller's.
    assert (isolated_ws / "foo.txt").is_file()
    assert (isolated_ws / "foo.txt").read_text() == "hi"
    assert not (caller_ws / "foo.txt").exists(), (
        f"isolation breach: file leaked to caller workspace {caller_ws}"
    )


def test_isolate_plus_worktree_returns_400(base: tuple[str, Path]) -> None:
    url, _ = base
    status, body = _post(
        url + "/api/session",
        {"driver": "deterministic", "isolate": True, "workspace_shape": "worktree"},
    )
    assert status == 400, body
    assert "mutually exclusive" in json.dumps(body)
