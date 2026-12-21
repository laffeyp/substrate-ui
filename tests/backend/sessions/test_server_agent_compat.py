# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that `/api/agent` makes a session at its first request and sends later ones to it as
turns."""

from __future__ import annotations

import threading
import uuid
from pathlib import Path
from urllib.parse import quote

import pytest
from support.serving import call  # noqa: E402
from topologies.session.session_management import state_folders  # noqa: E402
from substrate import read_record  # noqa: E402

import server  # noqa: E402


def _post(url: str) -> tuple[int, dict]:
    status, payload = call("POST", url, timeout=60)
    assert status < 400, (status, payload)
    return status, payload


def test_first_call_creates_session_and_returns_record(
    app: server.App, base_and_store: tuple[str, Path]
) -> None:
    url, _ = base_and_store
    status, body = _post(url + "/api/agent?session=demo&task=hello")
    assert status == 200, body
    assert body["ok"] is True
    assert body["session_id"].startswith("s_")
    assert body["record"], "record path missing"
    m = app.sessions.catalog.get(body["session_id"])
    assert m is not None
    assert m.name == "demo"


def test_second_call_same_session_reuses_it(
    app: server.App, base_and_store: tuple[str, Path]
) -> None:
    url, _ = base_and_store
    _, first = _post(url + "/api/agent?session=demo&task=hello")
    _, second = _post(url + "/api/agent?session=demo&task=again")
    assert first["session_id"] == second["session_id"]
    record_root = Path(app.sessions.catalog.get(first["session_id"]).record_root)
    ums = [e for e in read_record(record_root) if "UserMessage" in str(e.get("kind", ""))]
    assert len(ums) == 2, f"expected two UserMessages, got {len(ums)}"


def test_model_param_maps_to_driver(app: server.App, base_and_store: tuple[str, Path]) -> None:
    url, _ = base_and_store
    _, body = _post(url + "/api/agent?session=det&task=hi&model=deterministic")
    m = app.sessions.catalog.get(body["session_id"])
    assert m.driver == "deterministic"


def test_legacy_true_gets_the_bridge(base_and_store: tuple[str, Path]) -> None:
    url, _ = base_and_store
    status, body = _post(url + "/api/agent?legacy=true&model=deterministic")
    assert status == 200, body
    assert "deprecated" not in body and "name" not in body
    assert body["session_id"].startswith("s_") and body["status"] == "parked"


def test_concurrent_same_session_serializes(
    app: server.App, base_and_store: tuple[str, Path]
) -> None:
    url, _ = base_and_store
    results: list[dict] = []

    def _hit(text: str) -> None:
        _s, body = _post(url + f"/api/agent?session=serialised&task={text}")
        results.append(body)

    t1 = threading.Thread(target=_hit, args=("first",))
    t2 = threading.Thread(target=_hit, args=("second",))
    t1.start()
    t2.start()
    t1.join(timeout=60)
    t2.join(timeout=60)
    assert len(results) == 2
    assert results[0]["session_id"] == results[1]["session_id"]
    record_root = Path(app.sessions.catalog.get(results[0]["session_id"]).record_root)
    ums = [e for e in read_record(record_root) if "UserMessage" in str(e.get("kind", ""))]
    assert len(ums) == 2


@pytest.mark.parametrize("name", ["..", "a/b", "/abs", ".hidden", "a b"])
def test_session_name_must_be_one_path_component(
    base_and_store: tuple[str, Path], name: str
) -> None:
    url, _ = base_and_store
    status, body = call("POST", url + f"/api/agent?session={quote(name, safe='')}&task=hi")
    assert status == 400, body
    assert "session" in body.get("error", ""), body


def test_traversal_name_makes_no_folder_outside_the_base(base_and_store: tuple[str, Path]) -> None:
    url, _ = base_and_store
    leaf = f"escape-{uuid.uuid4().hex[:8]}"
    escaped = (state_folders.sessions_base() / f"../../{leaf}").resolve()
    status, body = call("POST", url + f"/api/agent?session=../../{leaf}&task=hi")
    assert status == 400, body
    assert not escaped.exists()


def test_refused_workspace_gets_the_create_routes_answer(base_and_store: tuple[str, Path]) -> None:
    url, _ = base_and_store
    created_status, created = call(
        "POST", url + "/api/session", {"workspace": "relative/dir", "driver": "deterministic"}
    )
    assert created_status == 400, created
    status, body = call(
        "POST", url + "/api/agent?session=wsrefused&task=hi&workspace=relative%2Fdir"
    )
    assert status == 400, body
    assert body == created
    assert not (state_folders.sessions_base() / "wsrefused").exists()


@pytest.mark.parametrize(
    ("query", "refusal"),
    [
        ("model=ollama", "model=ollama needs name=<ollama tag>"),
        (
            "model=nobody",
            "unknown model 'nobody'; one of: deterministic, ollama, claude, codex, cursor-agent",
        ),
        ("session=a%2Fb&model=nobody", "session must be one path component, got 'a/b'"),
        (
            "workspace=here",
            "workspace must be an absolute path (or start with ~), got 'here'",
        ),
    ],
)
def test_a_refused_request_is_told_why(
    app: server.App, base_and_store: tuple[str, Path], query: str, refusal: str
) -> None:
    assert call("POST", f"{base_and_store[0]}/api/agent?{query}") == (400, {"error": refusal})
    assert app.sessions.catalog.list_all() == []


@pytest.mark.usefixtures("own_sessions_folder")
def test_the_agent_bridge_refuses_an_unknown_model(app: server.App, base: str) -> None:
    status, answer = call("POST", base + "/api/agent?model=codex-typo&task=hi")
    assert status == 400, answer
    assert "unknown model 'codex-typo'" in answer["error"]
    assert app.sessions.catalog.list_all() == []
    status, answer = call("POST", base + "/api/agent?model=deterministic&task=hi")
    assert status == 200, answer
