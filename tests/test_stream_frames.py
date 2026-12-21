# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The bytes each event stream puts on the wire, frame by frame."""

from __future__ import annotations

import base64
import http.client
import os
import sys
from collections.abc import Iterator
from contextlib import closing
from pathlib import Path
from urllib.parse import quote, urlparse

import msgspec
import pytest
from support.serving import call, serving

import server
from backend.sessions import routes_events
from backend.workspace import routes_read
from substrate import read_record
from topologies.session.model_drivers import cli_catalog
from topologies.session.model_drivers.driver import Driver

PING = b": ping\n\n"


@pytest.fixture
def base() -> Iterator[str]:
    with serving(server.App()) as url:
        yield url


@pytest.fixture
def session(base: str, tmp_path: Path) -> tuple[str, Path]:
    workspace = tmp_path / "workspace"
    workspace.mkdir()
    (workspace / "a.txt").write_text("a\n")
    asked = {"driver": "deterministic", "workspace": str(workspace)}
    status, created = call("POST", f"{base}/api/session", asked)
    assert status == 200, created
    path = f"/api/session/{created['session_id']}"
    assert call("POST", f"{base}{path}/turn", {"text": "hello"})[0] == 200
    return path, Path(created["record"])


def _connection(base: str) -> http.client.HTTPConnection:
    address = urlparse(base)
    return http.client.HTTPConnection(str(address.hostname), address.port, timeout=15)


def _whole(base: str, path: str) -> bytes:
    with closing(_connection(base)) as connection:
        connection.request("GET", path)
        return connection.getresponse().read()


def test_a_sign_in_sends_its_output_and_its_exit(
    base: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    command = (sys.executable, "-c", "print('failed'); raise SystemExit(3)")
    driver = Driver(name="failing", login_command=command)
    monkeypatch.setitem(cli_catalog.KNOWN_CLI_ADAPTERS, "failing", driver)
    sign_in_id = call("POST", f"{base}/api/cli/failing/pty/start")[1]["sid"]
    stream = f"/api/cli/failing/pty/stream/{sign_in_id}"
    _whole(base, stream)
    output = base64.b64encode(b"failed\r\n")
    assert _whole(base, stream) == (
        b"data: " + output + b'\n\nevent: exit\ndata: {"exit_code":3}\n\n'
    )


def test_a_record_sends_each_event_and_a_session_its_number_too(
    base: str, session: tuple[str, Path]
) -> None:
    path, record = session
    assert call("POST", f"{base}{path}/end", {"source": "user_end"})[0] == 200
    rows = [
        (row["seq"], msgspec.json.encode(row)) for row in read_record(record, resolve_blobs=True)
    ]
    by_path = f"/api/records/by-path/events?path={quote(str(record))}"
    assert _whole(base, by_path) == b"".join(b"data: " + row + b"\n\n" for _, row in rows)
    numbered = [b"id: %d\ndata: " % number + row + b"\n\n" for number, row in rows]
    assert _whole(base, f"{path}/events") == b"".join(numbered) + b"event: end\ndata: end\n\n"


def test_a_session_with_nothing_new_sends_a_ping(
    base: str, session: tuple[str, Path], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(routes_events, "_PING_S", 0.0)
    with closing(_connection(base)) as connection:
        connection.request("GET", f"{session[0]}/events?since_seq=10000")
        assert connection.getresponse().read(2 * len(PING)) == 2 * PING


def test_a_watch_sends_that_it_is_ready_then_a_change_then_a_ping(
    base: str, session: tuple[str, Path], tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    ready = b'event: ready\ndata: {"files":1,"truncated":false}\n\n'
    change = b'data: {"changes":[{"path":"b.txt","change":"created"}]}\n\n'
    (tmp_path / "b.txt").write_text("b\n")
    with closing(_connection(base)) as connection:
        connection.request("GET", f"{session[0]}/files/watch")
        answer = connection.getresponse()
        assert answer.read(len(ready)) == ready
        os.replace(tmp_path / "b.txt", tmp_path / "workspace" / "b.txt")
        assert answer.read(len(change)) == change
        monkeypatch.setattr(routes_read, "_WATCH_PING_S", 0.0)
        assert answer.read(len(PING)) == PING
