# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a session is created with its role and keeps it in its manifest."""

from __future__ import annotations

import functools

import json
from pathlib import Path

import pytest
from substrate import read_record
from support.serving import call  # noqa: E402

import server  # noqa: E402
from topologies.session.session_management.session_creation.from_manifest import (
    topology_from_manifest,
)  # noqa: E402
from support.registry_build import make_registry  # noqa: E402


def _post(url: str, body: dict) -> tuple[int, dict]:
    status, payload = call("POST", url, body, timeout=10)
    return status, payload


def test_default_role_when_absent(app: server.App, base_and_store: tuple[str, Path]) -> None:
    url, _ = base_and_store
    status, body = _post(url + "/api/session", {"driver": "deterministic"})
    assert status == 200, body
    assert body["role"] == "default"
    sid = body["session_id"]
    manifest = app.sessions.catalog.get(sid)
    assert manifest.role == "default"


def test_custom_role_that_resolves(base_and_store: tuple[str, Path]) -> None:
    url, _ = base_and_store
    status, body = _post(
        url + "/api/session",
        {"driver": "deterministic", "role": "default"},
    )
    assert status == 200, body
    assert body["role"] == "default"


def test_unknown_role_returns_400(base_and_store: tuple[str, Path]) -> None:
    url, _ = base_and_store
    status, body = _post(
        url + "/api/session",
        {"driver": "deterministic", "role": "does-not-exist-xyz"},
    )
    assert status == 400, body
    combined = json.dumps(body)
    assert "does-not-exist-xyz" in combined


def test_role_survives_boot_scan(app: server.App, base_and_store: tuple[str, Path]) -> None:
    url, base_path = base_and_store
    status, body = _post(url + "/api/session", {"driver": "deterministic", "role": "default"})
    assert status == 200
    sid = body["session_id"]

    fresh = make_registry(
        base=base_path,
        session_topology_factory=functools.partial(topology_from_manifest, app.sessions.opening),
    )
    fresh.catalog.boot_scan()
    reloaded = fresh.catalog.get(sid)
    assert reloaded is not None
    assert reloaded.role == "default"


@pytest.mark.usefixtures("own_sessions_folder")
def test_a_workspace_role_prompt_rides_the_record(
    app: server.App, base: str, tmp_path: Path
) -> None:
    workspace = tmp_path / "ws"
    prompt = workspace / ".substrate" / "prompts" / "auditor.md"
    prompt.parent.mkdir(parents=True)
    prompt.write_text("You audit ledgers.\n")
    status, created = call(
        "POST",
        base + "/api/session",
        {"driver": "deterministic", "workspace": str(workspace), "role": "auditor"},
    )
    assert status == 200, created
    session_id = created["session_id"]
    status, turn = call("POST", base + f"/api/session/{session_id}/turn", {"text": "hello"})
    assert status == 200, turn
    record_root = Path(app.sessions.catalog.get(session_id).record_root)
    fragments = [
        event["payload"]
        for event in read_record(record_root, resolve_blobs=True)
        if event["kind"] == "PromptFragment" and event["payload"]["source"] == "role"
    ]
    assert len(fragments) == 1, "the role producer never ran"
    assert fragments[0]["text"] == "You audit ledgers.\n"
    assert fragments[0]["provenance"]["resolved_from"] == str(prompt)


@pytest.mark.usefixtures("own_sessions_folder")
def test_a_role_only_in_the_server_cwd_is_refused(
    base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    server_folder = tmp_path / "server-cwd"
    prompt = server_folder / ".substrate" / "prompts" / "cwd-only.md"
    prompt.parent.mkdir(parents=True)
    prompt.write_text("from the server cwd\n")
    monkeypatch.chdir(server_folder)
    workspace = tmp_path / "ws"
    workspace.mkdir()
    status, answer = call(
        "POST",
        base + "/api/session",
        {"driver": "deterministic", "workspace": str(workspace), "role": "cwd-only"},
    )
    assert status == 400, answer


@pytest.mark.usefixtures("own_sessions_folder")
def test_bundle_and_role_names_are_one_path_component(base: str) -> None:
    status, answer = call(
        "POST", base + "/api/session", {"driver": "deterministic", "role": "../escape"}
    )
    assert status == 400, answer
    status, created = call("POST", base + "/api/session", {"driver": "deterministic"})
    assert status == 200
    session = f"{base}/api/session/{created['session_id']}"
    status, answer = call("PATCH", session, {"bundle": "../../etc"})
    assert status == 400, answer
