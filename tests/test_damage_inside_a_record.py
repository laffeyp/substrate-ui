# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""One byte changed in the middle of a session's open segment: a turn, an edit recorded on it and
an end are refused with 410 `record_torn`, no byte of the file changes, the session reads
interrupted before and after a restart, and a delete still works. The refusal says where the
record is damaged and that nothing was written."""

from __future__ import annotations

import functools
import shutil
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import pytest

import server
from _serving import call, serving
from fixtures.workspace_builder import build_repo_workspace
from orchestration import state_folders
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
    assert f"damaged at seq {damaged.line}." in body["detail"]
    assert "line" not in body["detail"]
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


FIXTURE_RECORD = Path(__file__).parent / "orchestration/fixtures/records/session/ci_mode.record"


def _flip_middle_line(hot: Path) -> int:
    lines = hot.read_bytes().split(b"\n")
    line = (len(lines) - 1) // 2
    damaged_line = bytearray(lines[line])
    damaged_line[len(damaged_line) // 2] ^= 1
    lines[line] = bytes(damaged_line)
    hot.write_bytes(b"\n".join(lines))
    return line


@pytest.fixture
def two_records(app: server.App, tmp_path: Path) -> Iterator[tuple[str, Damaged]]:
    runs = state_folders.runs_dir()
    runs.mkdir(parents=True, exist_ok=True)
    for name in ("healthy", "broken"):
        shutil.rmtree(runs / f"{name}.record", ignore_errors=True)
        shutil.copytree(FIXTURE_RECORD, runs / f"{name}.record")
    _flip_middle_line(next((runs / "broken.record").glob("events-*.open.jsonl")))
    workspace = build_repo_workspace(tmp_path / "ws", tmp_path / "outside")
    app.install_registry(tmp_path / "sessions")
    with serving(app) as base:
        status, made = call(
            "POST", base + "/api/session", {"driver": "deterministic", "workspace": str(workspace)}
        )
        assert status == 200, made
        session_id = str(made["session_id"])
        assert call("POST", f"{base}/api/session/{session_id}/turn", {"text": "one"})[0] == 200
        hot = next(Path(made["record"]).glob("events-*.open.jsonl"))
        line = _flip_middle_line(hot)
        yield (
            base,
            Damaged(
                app, base, tmp_path / "sessions", workspace, session_id, hot, line, hot.read_bytes()
            ),
        )


def test_one_damaged_record_leaves_the_record_list_whole(
    two_records: tuple[str, Damaged],
) -> None:
    base, _ = two_records
    status, rows = call("GET", base + "/api/records")
    assert status == 200, rows
    by_name = {row["name"]: row for row in rows}
    assert {"healthy", "broken"} <= set(by_name)
    assert by_name["healthy"]["total_events"] > 0
    assert by_name["broken"]["status"] == "incomplete"
    assert "damaged at seq" in by_name["broken"]["damage"]


def test_a_view_of_a_damaged_record_is_refused_as_damage_and_the_file_keeps_its_bytes(
    two_records: tuple[str, Damaged],
) -> None:
    base, damaged = two_records
    broken = state_folders.runs_dir() / "broken.record"
    before = next(broken.glob("events-*.open.jsonl")).read_bytes()
    for route in ("", "/run_graph", "/summary"):
        status, body = call("GET", f"{base}/api/records/broken{route}")
        assert (status, body["error"]) == (410, RECORD_TORN), (route, body)
    assert call("GET", f"{base}/api/records/healthy/run_graph")[0] == 200
    assert next(broken.glob("events-*.open.jsonl")).read_bytes() == before
    status, body = call("GET", damaged.url("language"))
    assert (status, body["error"]) == (410, RECORD_TORN), body
    assert f"damaged at seq {damaged.line}." in body["detail"]
    assert damaged.hot.read_bytes() == damaged.before


def test_a_turn_carrying_a_context_slice_is_refused_as_damage_not_faulted(
    two_records: tuple[str, Damaged],
) -> None:
    _, damaged = two_records
    body = {"text": "again", "context": {"parent_seq_range": [0, 5], "kinds": []}}
    _refused_as_damage(call("POST", damaged.url("turn"), body), damaged)


def test_the_boot_scan_keeps_every_session_when_one_record_is_damaged(
    two_records: tuple[str, Damaged],
) -> None:
    _, damaged = two_records
    fresh = make_registry(
        base=damaged.sessions_folder,
        session_topology_factory=functools.partial(topology_from_manifest, damaged.app.opening),
    )
    fresh.catalog.boot_scan()
    manifests = {m.session_id: m for m in fresh.catalog.list_all()}
    assert str(manifests[damaged.session_id].status) == SessionStatus.INTERRUPTED


def test_the_language_child_reports_damage_as_damage(
    two_records: tuple[str, Damaged], monkeypatch: pytest.MonkeyPatch
) -> None:
    _, damaged = two_records
    monkeypatch.setattr("orchestration.language.child_process.LANGUAGE_IN_PROCESS_MAX_BYTES", 0)
    status, body = call("GET", damaged.url("language"), timeout=60)
    assert (status, body["error"]) == (410, RECORD_TORN), body
    assert f"damaged at seq {damaged.line}." in body["detail"]


def test_an_event_attachment_on_a_damaged_record_is_refused_in_words_not_faulted(
    two_records: tuple[str, Damaged],
) -> None:
    _, damaged = two_records
    body = {"text": "look", "attachments": [{"kind": "event", "label": "e", "ref": "seq:1"}]}
    status, answer = call("POST", damaged.url("turn"), body)
    assert status == 400, answer
    assert f"damaged at seq {damaged.line}." in answer["error"]
    assert damaged.hot.read_bytes() == damaged.before
