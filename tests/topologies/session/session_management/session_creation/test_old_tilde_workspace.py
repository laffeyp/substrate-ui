# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a session whose manifest holds a workspace under `~` runs its driver in the user's
home, and not in a folder of that name."""

from __future__ import annotations

from substrate_language_models.model_call import Responder
import asyncio
import sys
from pathlib import Path
from typing import Any

import pytest
from substrate import substrate_home
from substrate_language_models.model_call import ModelRequest
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.manifest import SessionStatus

import server
from topologies.session.session_management.session_creation.from_manifest import (
    topology_from_manifest,
)

_PWD = [
    sys.executable,
    "-c",
    "import json, os; print(json.dumps({'type': 'result', 'result': os.getcwd(), 'usage': {}}))",
]


@pytest.mark.usefixtures("claude_answers_context")
def test_a_tilde_workspace_runs_the_cli_in_the_sandbox(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    app = server.App(tmp_path / "sessions")
    monkeypatch.setattr(app.cli_versions, "command", lambda name, version=None: list(_PWD))
    built: list[Any] = []
    real = app.responders.responder

    def spy(name: str, params: dict[str, Any] | None = None, **kw: object) -> Responder:
        responder = real(name, params, **kw)
        built.append(responder)
        return responder

    monkeypatch.setattr(app.responders, "responder", spy)
    sandbox = substrate_home() / "sandbox"
    sandbox.mkdir(parents=True, exist_ok=True)
    manifest = SessionManifest(
        session_id="s_tilde159",
        name=None,
        created_at=0.0,
        driver="claude",
        workspace="~/.substrate/sandbox",
        workspace_shape="flat",
        record_root=str(substrate_home() / "sessions" / "s_tilde159" / "record"),
        status=SessionStatus.PARKED,
        bundle="session",
        seed="",
        driver_params={"driver_version": "opus-4-5"},
    )
    topology_from_manifest(app.sessions.opening, manifest)
    assert built, "the turn builder resolved no driver"
    reply = asyncio.run(built[0].respond(ModelRequest(prompt="where are you?")))
    assert reply.text == str(sandbox.resolve())
