# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""POST /api/session/<id>/file/written (sprint 717; connection refactor stage 5).

The service host writes a save's file itself and asks the daemon, which owns the record, to put the edit on
it. This route is that ask: it answers what the daemon's own `PUT /file` puts on the record, from the same
function (`Handler._append_file_written`), and writes nothing else (no file, no FILE_WRITTEN).
"""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import pytest

import server
from _serving import call, serving
from fixtures.workspace_builder import COMMITTED, build_repo_workspace
from signals_gen import FileWrittenWritten
from substrate_boundary import read_record

TRACE = Path(__import__("os").environ["SUBSTRATE_TRACE_DIR"]) / "server.jsonl"


class Daemon:
    def __init__(self, app: server.App, base: str, sid: str, ws: Path) -> None:
        self.app, self.base, self.sid, self.ws = app, base, sid, ws

    def url(self, rest: str) -> str:
        return f"{self.base}/api/session/{self.sid}/{rest}"

    def entries(self) -> list[dict[str, Any]]:
        manifest = self.app.registry.get(self.sid)  # type: ignore[union-attr]
        root = manifest.record_root  # type: ignore[union-attr]
        return [e for e in read_record(root) if e["kind"] == "FileWritten"]


@pytest.fixture
def daemon(app: server.App, tmp_path: Path) -> Iterator[Daemon]:
    ws = build_repo_workspace(tmp_path / "ws", tmp_path / "outside")
    app.install_registry(tmp_path / "sessions")
    with serving(app) as base:
        status, made = call(
            "POST", base + "/api/session", {"driver": "deterministic", "workspace": str(ws)}
        )
        assert status == 200, made
        yield Daemon(app, base, str(made["session_id"]), ws)


def _trace_names() -> list[str]:
    return [json.loads(line)["name"] for line in TRACE.read_text().splitlines()]


def test_the_edit_goes_on_the_record_as_the_daemons_own_write_puts_it(daemon: Daemon) -> None:
    assert call("POST", daemon.url("turn"), {"text": "hello"})[0] == 200
    readme = COMMITTED["README.md"].decode()
    status, put = call("PUT", daemon.url("file?path=README.md"), {"text": "# Own\n"})
    assert status == 200 and put["written"] == FileWrittenWritten.AT_REST
    status, out = call(
        "POST",
        daemon.url("file/written"),
        {"path": "README.md", "old_text": "# Own\n", "new_text": "# Asked\n", "view": "editor"},
    )
    assert status == 200
    assert out["written"] == FileWrittenWritten.AT_REST and out["seq"] > put["seq"]
    own, asked = daemon.entries()
    assert (own["payload"]["old_text"], own["payload"]["new_text"]) == (readme, "# Own\n")
    assert asked["seq"] == out["seq"]
    assert asked["payload"] == {  # same fields, same order, as the daemon's own entry
        **{k: own["payload"][k] for k in own["payload"]},
        "old_text": "# Own\n",
        "new_text": "# Asked\n",
    }
    assert list(asked["payload"]) == list(own["payload"])


def test_a_new_file_has_no_old_text_and_a_session_with_no_record_is_off_the_record(
    daemon: Daemon,
) -> None:
    status, out = call(
        "POST",
        daemon.url("file/written"),
        {"path": "fresh.txt", "old_text": None, "new_text": "x\n", "view": "editor"},
    )
    assert (status, out) == (200, {"written": FileWrittenWritten.OFF_RECORD, "seq": None})
    assert daemon.entries() == []
    assert call("POST", daemon.url("turn"), {"text": "hi"})[0] == 200
    status, out = call(
        "POST",
        daemon.url("file/written"),
        {"path": "fresh.txt", "old_text": None, "new_text": "x\n", "view": "send"},
    )
    assert status == 200 and out["written"] == FileWrittenWritten.AT_REST
    [entry] = daemon.entries()
    assert entry["payload"]["old_text"] is None and entry["payload"]["view"] == "send"


def test_it_refuses_what_is_not_an_edit_and_writes_neither_a_file_nor_a_tag(daemon: Daemon) -> None:
    assert call("POST", daemon.url("turn"), {"text": "hello"})[0] == 200
    before = sorted(p.name for p in daemon.ws.rglob("*"))
    marks = _trace_names().count(server.Signal.FILE_WRITTEN)
    good = {"path": "README.md", "old_text": "a", "new_text": "b", "view": "editor"}
    for body, message in [
        ({**good, "path": 5}, "body needs `path`, `new_text` and `view`, strings"),
        ({**good, "new_text": None}, "body needs `path`, `new_text` and `view`, strings"),
        ({**good, "view": 1}, "body needs `path`, `new_text` and `view`, strings"),
        ({**good, "old_text": 5}, "`old_text` is a string or null"),
        ({}, "body needs `path`, `new_text` and `view`, strings"),
    ]:
        assert call("POST", daemon.url("file/written"), body) == (400, {"error": message}), body
    assert call("POST", f"{daemon.base}/api/session/s_nope/file/written", good) == (
        404,
        {"error": "unknown session 's_nope'"},
    )
    with pytest.raises(HTTPError) as caught:
        urlopen(Request(daemon.url("file/written"), data=b"not json", method="POST"))  # noqa: S310
    with caught.value:
        assert caught.value.code == 400
    assert daemon.entries() == []
    assert sorted(p.name for p in daemon.ws.rglob("*")) == before
    assert _trace_names().count(server.Signal.FILE_WRITTEN) == marks


def test_the_body_is_the_files_old_and_new_text_and_has_no_cap(daemon: Daemon) -> None:
    assert call("POST", daemon.url("turn"), {"text": "hello"})[0] == 200
    text = "x" * (4 * 1024 * 1024 + 10)
    status, out = call(
        "POST",
        daemon.url("file/written"),
        {"path": "big.txt", "old_text": text, "new_text": text + "y", "view": "editor"},
    )
    assert status == 200 and out["written"] == FileWrittenWritten.AT_REST
    [entry] = daemon.entries()  # a text this large is held on the record as a blob, not inline
    assert entry["seq"] == out["seq"]
