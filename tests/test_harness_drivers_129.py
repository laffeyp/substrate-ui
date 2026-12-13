# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""UI sprint 129: the daemon's `POST /api/session/<id>/mcp` hands JSON-RPC to the kernel."""

from __future__ import annotations

import json
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import pytest
from _serving import call, serving

import server


@pytest.fixture
def base(app: server.App, tmp_path: Path) -> str:
    app.install_registry(base=tmp_path)
    with serving(app) as url:
        yield url


def test_the_mcp_endpoint(app: server.App, base: str) -> None:
    status, body = call(
        "POST",
        base + "/api/session/s_nope/mcp",
        {"jsonrpc": "2.0", "id": 1, "method": "initialize"},
    )
    assert status == 404, body
    _s, created = call("POST", base + "/api/session", {"driver": "deterministic"})
    sid = created["session_id"]
    status, body = call(
        "POST",
        base + f"/api/session/{sid}/mcp",
        {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}},
    )
    assert status == 200 and body["result"]["serverInfo"]["name"] == "substrate"
    status, _body = call(
        "POST",
        base + f"/api/session/{sid}/mcp",
        {"jsonrpc": "2.0", "method": "notifications/initialized"},
    )
    assert status == 202
    status, body = call(
        "POST",
        base + f"/api/session/{sid}/mcp",
        {
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/call",
            "params": {"name": "write_file", "arguments": {}},
        },
    )
    assert status == 200 and body["error"]["code"] == -32000


def test_the_mcp_endpoint_answers_400_to_a_body_that_is_not_json(
    app: server.App, base: str
) -> None:
    _s, created = call("POST", base + "/api/session", {"driver": "deterministic"})
    session_id = created["session_id"]
    with pytest.raises(HTTPError) as caught:
        urlopen(Request(base + f"/api/session/{session_id}/mcp", data=b"not json", method="POST"))  # noqa: S310
    with caught.value:
        assert caught.value.code == 400
        assert "not JSON" in json.loads(caught.value.read())["error"]


def test_the_daemon_knows_its_address(app: server.App, base: str) -> None:
    assert app.responders.mcp_base == base.rstrip("/")
