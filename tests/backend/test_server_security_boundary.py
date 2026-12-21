# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks what a page of another site cannot do: a request with a foreign `Host` or `Origin` is
refused, and a GET changes nothing. Jackson et al., "Protecting Browsers from DNS Rebinding
Attacks", and RFC 9110, 9.2.1, give the two rules."""

from __future__ import annotations

from pathlib import Path

import pytest
from support.serving import BODY_LIMIT_BYTES, call, call_raw  # noqa: E402

import server  # noqa: E402

pytestmark = pytest.mark.usefixtures("own_sessions_folder")


def _port(url: str) -> str:
    return url.rsplit(":", 1)[1]


def test_a_foreign_host_is_refused_on_every_method(base: str) -> None:
    evil = {"Host": f"evil.test:{_port(base)}"}
    for method, path, body in (
        ("GET", "/api/models", None),
        ("POST", "/api/session", {"driver": "deterministic"}),
        ("PATCH", "/api/session/s_x", {"name": "x"}),
        ("DELETE", "/api/session/s_x", None),
    ):
        status, payload = call(method, base + path, body, headers=evil)
        assert status == 403, (method, status, payload)
        assert "Host" in payload["error"]


def test_the_dns_rebinding_shape_creates_no_session(app: server.App, base: str) -> None:
    port = _port(base)
    status, _ = call(
        "POST",
        base + "/api/session",
        {"driver": "deterministic"},
        headers={"Host": f"evil.test:{port}", "Origin": f"http://evil.test:{port}"},
    )
    assert status == 403
    assert app.sessions.catalog.list_all() == []


def test_loopback_hosts_on_the_bound_port_pass(base: str) -> None:
    port = _port(base)
    for host in (f"127.0.0.1:{port}", f"localhost:{port}"):
        assert call("GET", base + "/api/models", headers={"Host": host})[0] == 200


def test_a_foreign_origin_is_refused_and_a_same_origin_one_passes(base: str) -> None:
    port = _port(base)
    host = f"127.0.0.1:{port}"
    assert call("GET", base + "/api/models", headers={"Origin": "http://evil.test"})[0] == 403
    status, _ = call(
        "POST",
        base + "/api/session",
        {"driver": "deterministic"},
        headers={"Origin": "http://evil.test"},
    )
    assert status == 403
    status, body = call(
        "POST",
        base + "/api/session",
        {"driver": "deterministic"},
        headers={"Host": host, "Origin": f"http://{host}"},
    )
    assert status == 200, body


def test_a_body_over_the_cap_is_413(base: str) -> None:
    status, _ = call_raw(
        "POST",
        base + "/api/session",
        None,
        headers={"Content-Length": str(BODY_LIMIT_BYTES + 1)},
    )
    assert status == 413


@pytest.mark.parametrize(
    "path", ["/api/session", "/api/cli/claude/pty/stdin/" + "0" * 32], ids=["session", "pty-stdin"]
)
def test_a_content_length_that_is_not_an_integer_is_400(base: str, path: str) -> None:
    status, payload = call_raw("POST", base + path, None, headers={"Content-Length": "abc"})
    assert status == 400, payload
    assert b"Content-Length" in payload


def test_records_by_path_no_longer_serves_tmp(base: str, tmp_path: Path) -> None:
    rec = Path("/tmp") / f"substrate-sec-{tmp_path.name}.record"
    rec.mkdir(exist_ok=True)
    try:
        status, _ = call("GET", base + f"/api/records/by-path/events?path={rec}")
        assert status in (403, 404)
        assert status != 200
    finally:
        rec.rmdir()


def test_a_request_cannot_name_its_own_cli_argv(base: str) -> None:
    marker = Path("/tmp/pwned-110")
    marker.unlink(missing_ok=True)
    call("POST", base + f"/api/agent?legacy=true&model=cli&command=/usr/bin/touch%20{marker}")
    assert not marker.exists(), "the request's own argv ran"
