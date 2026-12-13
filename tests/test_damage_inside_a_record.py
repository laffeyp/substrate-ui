# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""One byte changed in the middle of a session's open segment: a turn, an edit recorded on it and
an end are refused with 410 `record_torn`, no byte of the file changes, the session reads
interrupted before and after a restart, and a delete still works. The refusal says where the
record is damaged and that nothing was written."""

from __future__ import annotations

import functools
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pytest

import server
from _serving import call, serving
from fixtures.workspace_builder import build_repo_workspace
from orchestration.opening.from_manifest import topology_from_manifest
from orchestration.registry.manifest import SessionStatus
from session_errors import RECORD_TORN
from support.registry_build import make_registry


@dataclass
class Damaged:
    app: server.App
    base: str
    sessions_folder: Path
    workspace: Path
    session_id: str
    hot: Path
    line: int
    before: bytes

    def url(self, rest: str) -> str:
        return f"{self.base}/api/session/{self.session_id}/{rest}"

    def user_messages(self) -> int:
        return self.hot.read_bytes().count(b'"kind":"UserMessage"')

    def status(self) -> str:
        manifest = self.app.sessions.catalog.get(self.session_id)  # type: ignore[union-attr]
        assert manifest is not None
        return str(manifest.status)

    def after_a_restart(self) -> str:
        fresh = make_registry(
            base=self.sessions_folder,
            session_topology_factory=functools.partial(topology_from_manifest, self.app.opening),
        )
        fresh.catalog.boot_scan()
        manifest = fresh.catalog.get(self.session_id)
        assert manifest is not None
        return str(manifest.status)


@pytest.fixture
def damaged(app: server.App, tmp_path: Path) -> Iterator[Damaged]:
    workspace = build_repo_workspace(tmp_path / "ws", tmp_path / "outside")
    sessions_folder = tmp_path / "sessions"
    app.install_registry(sessions_folder)
    with serving(app) as base:
        status, made = call(
            "POST", base + "/api/session", {"driver": "deterministic", "workspace": str(workspace)}
        )
        assert status == 200, made
        session_id = str(made["session_id"])
        for text in ("one", "two", "three"):
            assert call("POST", f"{base}/api/session/{session_id}/turn", {"text": text})[0] == 200
        hot = max(Path(made["record"]).glob("events-*.open.jsonl"), key=lambda p: p.stat().st_size)
        lines = hot.read_bytes().split(b"\n")
        line = (len(lines) - 1) // 2
        damaged_line = bytearray(lines[line])
        damaged_line[len(damaged_line) // 2] ^= 1
        lines[line] = bytes(damaged_line)
        hot.write_bytes(b"\n".join(lines))
        yield Damaged(
            app, base, sessions_folder, workspace, session_id, hot, line, hot.read_bytes()
        )


def _refused_as_damage(answer: tuple[int, Any], damaged: Damaged) -> None:
    status, body = answer
    assert status == 410, body
    assert body["error"] == RECORD_TORN
    assert body["failure_class"] == RECORD_TORN
    assert body["status"] == SessionStatus.INTERRUPTED
    assert f"line {damaged.line}" in body["detail"]
    assert f"seq {damaged.line} was expected" in body["detail"]
    assert "Nothing was written" in body["detail"]
    assert damaged.hot.read_bytes() == damaged.before


def test_a_turn_is_refused_and_the_record_keeps_every_message(damaged: Damaged) -> None:
    assert damaged.user_messages() == 3
    _refused_as_damage(call("POST", damaged.url("turn"), {"text": "four"}), damaged)
    assert damaged.user_messages() == 3
    assert damaged.status() == SessionStatus.INTERRUPTED


def test_an_end_is_refused_and_the_session_reads_interrupted_after_a_restart(
    damaged: Damaged,
) -> None:
    _refused_as_damage(call("POST", damaged.url("end"), None), damaged)
    assert damaged.status() == SessionStatus.INTERRUPTED
    assert damaged.after_a_restart() == SessionStatus.INTERRUPTED
    assert damaged.hot.read_bytes() == damaged.before


def test_an_edit_recorded_on_the_session_is_refused(damaged: Damaged) -> None:
    answer = call(
        "POST",
        damaged.url("file/written"),
        {"path": "README.md", "old_text": None, "new_text": "# New\n", "view": "editor"},
    )
    _refused_as_damage(answer, damaged)
    assert damaged.status() == SessionStatus.INTERRUPTED


def test_a_save_is_refused_and_leaves_the_file_as_it_was(damaged: Damaged) -> None:
    readme = damaged.workspace / "README.md"
    original = readme.read_bytes()
    answer = call("PUT", damaged.url("file?path=README.md"), {"text": "# New\n"})
    _refused_as_damage(answer, damaged)
    assert readme.read_bytes() == original


def test_a_restart_reads_the_session_interrupted_and_leaves_the_record_whole(
    damaged: Damaged,
) -> None:
    assert damaged.after_a_restart() == SessionStatus.INTERRUPTED
    assert damaged.hot.read_bytes() == damaged.before


def test_a_delete_still_works(damaged: Damaged) -> None:
    status, _ = call("DELETE", f"{damaged.base}/api/session/{damaged.session_id}")
    assert status == 204
    assert damaged.app.sessions.catalog.get(damaged.session_id) is None  # type: ignore[union-attr]
