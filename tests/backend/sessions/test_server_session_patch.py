# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks the change of a session's driver and name, in memory, on disk and after a new start, and
what is refused: a name already taken, an unknown session, an empty change and a field that
cannot change."""

from __future__ import annotations

import functools

import json
from pathlib import Path
from typing import Any

import pytest
from support.serving import call  # noqa: E402

import server  # noqa: E402
from topologies.session.model_drivers import cli_versions  # noqa: E402
from topologies.session.session_management.session_creation.from_manifest import (
    topology_from_manifest,
)  # noqa: E402
from support.registry_build import make_registry  # noqa: E402
from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate_language_models.model_call import Responder
from substrate_language_models.model_capabilities import CommandMetadata
from support.serving import post


def _patch_json(url: str, body: dict) -> tuple[int, dict]:
    status, payload = call("PATCH", url, body, timeout=15)
    return status, payload


def _create(
    base_and_store: str, workspace: Path, name: str | None = None, driver: str = "deterministic"
) -> str:
    _s, body = post(
        base_and_store + "/api/session",
        {"driver": driver, "name": name, "workspace": str(workspace)},
    )
    return body["session_id"]


def test_patch_driver_updates_catalog_and_manifest_json(
    app: server.App, base_and_store: tuple[str, Path]
) -> None:
    url, tmp_path = base_and_store
    sid = _create(url, tmp_path / "wsp", name="switcher", driver="deterministic")
    status, body = _patch_json(url + f"/api/session/{sid}", {"driver": "claude"})
    assert status == 200
    assert body["driver"] == "claude"
    manifest = app.sessions.catalog.get(sid)
    assert manifest is not None
    assert manifest.driver == "claude"
    on_disk = json.loads((tmp_path / sid / "manifest.json").read_text())
    assert on_disk["driver"] == "claude"


def test_patch_driver_survives_registry_reboot(
    app: server.App, base_and_store: tuple[str, Path]
) -> None:
    url, tmp_path = base_and_store
    sid = _create(url, tmp_path / "wsp", name="rebooter", driver="deterministic")
    _s, _b = _patch_json(url + f"/api/session/{sid}", {"driver": "kimi-k2.6:cloud"})
    fresh = make_registry(
        base=tmp_path,
        session_topology_factory=functools.partial(topology_from_manifest, app.sessions.opening),
    )
    fresh.catalog.boot_scan()
    reloaded = fresh.catalog.get(sid)
    assert reloaded is not None
    assert reloaded.driver == "kimi-k2.6:cloud"


def test_patch_name_updates_by_name_index(
    app: server.App, base_and_store: tuple[str, Path]
) -> None:
    url, tmp_path = base_and_store
    sid = _create(url, tmp_path / "wsp", name="original")
    status, body = _patch_json(url + f"/api/session/{sid}", {"name": "renamed"})
    assert status == 200
    assert body["name"] == "renamed"
    assert app.sessions.names.by_name("renamed") == sid
    assert app.sessions.names.by_name("original") is None


def test_patch_name_collision_returns_409(base_and_store: tuple[str, Path]) -> None:
    url, tmp_path = base_and_store
    sid_a = _create(url, tmp_path / "a", name="alpha")
    _create(url, tmp_path / "b", name="beta")
    status, body = _patch_json(url + f"/api/session/{sid_a}", {"name": "beta"})
    assert status == 409
    assert "already taken" in body["error"]
    assert body["existing_session_id"] is not None


def test_patch_on_unknown_session_returns_404(base_and_store: tuple[str, Path]) -> None:
    url, _ = base_and_store
    status, body = _patch_json(url + "/api/session/s_nonexistent", {"driver": "claude"})
    assert status == 404
    assert "unknown session_id" in body["error"]


def test_patch_empty_body_returns_400(base_and_store: tuple[str, Path]) -> None:
    url, tmp_path = base_and_store
    sid = _create(url, tmp_path / "wsp", name="quiet")
    status, body = _patch_json(url + f"/api/session/{sid}", {})
    assert status == 400
    assert "no mutable fields" in body["error"]


def test_patch_deferred_field_returns_400_naming_the_field(
    base_and_store: tuple[str, Path],
) -> None:
    url, tmp_path = base_and_store
    sid = _create(url, tmp_path / "wsp", name="wanting-tools")
    status, body = _patch_json(url + f"/api/session/{sid}", {"seed": "other"})
    assert status == 400
    assert "seed" in body["error"]
    assert "not PATCH-able yet" in body["error"]


def test_patch_driver_and_version_store_both_and_the_next_turn_runs_that_model(
    app: server.App,
    base_and_store: tuple[str, Path],
    monkeypatch: pytest.MonkeyPatch,
    claude_answers_context: None,
) -> None:
    recorded = Path(__file__).parents[2] / "fixtures/model_lists/claude-initialize-2026-12-29.jsonl"
    answer = recorded.read_text(encoding="utf-8")
    monkeypatch.setattr(cli_versions, "program_answer", lambda command, asked: answer)
    model = cli_versions.parse_claude_models(answer).families[1].id
    url, tmp_path = base_and_store
    session_id = _create(url, tmp_path / "wsp", name="versioned")
    status, body = _patch_json(
        url + f"/api/session/{session_id}",
        {"driver": "claude", "driver_params": {"driver_version": model}},
    )
    assert status == 200, body
    manifest = app.sessions.catalog.get(session_id)
    assert manifest is not None
    assert (manifest.driver, manifest.driver_params) == ("claude", {"driver_version": model})
    built: list[tuple[str, ...]] = []
    build = app.responders.responder

    def noting_the_command(
        name: str,
        settings: dict[str, Any] | None = None,
        *,
        workspace: str | None = None,
        session_id: str | None = None,
    ) -> Responder:
        responder = build(name, settings, workspace=workspace, session_id=session_id)
        assert isinstance(responder, CommandMetadata)
        built.append(responder.command)
        return responder

    monkeypatch.setattr(app.responders, "responder", noting_the_command)
    assert app.sessions.opening is not None
    topology_from_manifest(app.sessions.opening, manifest)
    command = built[0]
    assert command[command.index("--model") + 1] == model, command


def test_patch_driver_composes_with_next_turn_topology_build(
    app: server.App, base_and_store: tuple[str, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    url, tmp_path = base_and_store
    sid = _create(url, tmp_path / "wsp", name="composer", driver="deterministic")
    status, _ = _patch_json(url + f"/api/session/{sid}", {"driver": "kimi-k2.6:cloud"})
    assert status == 200
    resolved: list[str] = []

    def stand_in_resolver(
        name: str,
        params: object = None,
        *,
        workspace: str | None = None,
        session_id: str | None = None,
    ) -> DeterministicResponder:
        resolved.append(name)
        return DeterministicResponder(seed=0)

    monkeypatch.setattr(app.responders, "responder", stand_in_resolver)
    topology_from_manifest(app.sessions.opening, app.sessions.catalog.get(sid))
    assert resolved[0] == "kimi-k2.6:cloud", resolved
