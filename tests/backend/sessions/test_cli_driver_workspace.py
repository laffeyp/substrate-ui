# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a command-line driver runs in its session's workspace, for two sessions on one
driver. The driver is a stand-in that prints where it runs."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest
from support.serving import call, serving  # noqa: E402
from substrate import read_record

import server  # noqa: E402

_PWD = [
    sys.executable,
    "-c",
    "import json, os; print(json.dumps({'type': 'result', 'result': os.getcwd(), 'usage': {}}))",
]


@pytest.fixture
def base(app: server.App, monkeypatch: pytest.MonkeyPatch) -> str:
    monkeypatch.setattr(app.cli_versions, "command", lambda name, version=None: list(_PWD))
    with serving(app) as url:
        yield url


def _reply(app: server.App, sid: str) -> str:
    replies = [
        e["payload"]["text"]
        for e in read_record(Path(app.sessions.catalog.get(sid).record_root))
        if e["kind"] == "ModelReply"
    ]
    assert replies, "no ModelReply on the record"
    return replies[-1].strip()


@pytest.mark.usefixtures("claude_answers_context")
def test_two_sessions_on_one_cli_driver_run_in_their_own_workspaces(
    app: server.App, base: str, tmp_path: Path
) -> None:
    spaces = [tmp_path / "ws-a", tmp_path / "ws-b"]
    for ws in spaces:
        ws.mkdir()
    sids = []
    for ws in spaces:
        status, body = call(
            "POST", base + "/api/session", {"driver": "claude", "workspace": str(ws)}
        )
        assert status == 200, body
        sids.append(body["session_id"])
    for sid in sids:
        status, body = call("POST", base + f"/api/session/{sid}/turn", {"text": "pwd"}, timeout=60)
        assert status == 200, body
    assert [Path(_reply(app, sid)) for sid in sids] == [ws.resolve() for ws in spaces]
