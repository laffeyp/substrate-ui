# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks how `scripts/development/read_trace.py` joins the files of one launch in order, and a
session's events to its record."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

import read_trace


def _rec(
    process: str,
    seq: int,
    name: str,
    wall: str,
    payload: dict,
    window_id: int | None = None,
    pane_id: int | None = None,
) -> dict:
    return {
        "boot_id": "b1",
        "process": process,
        "proc_seq": seq,
        "wall": wall,
        "window_id": window_id,
        "pane_id": pane_id,
        "name": name,
        "payload": payload,
    }


def _write(folder: Path, name: str, recs: list[dict]) -> None:
    folder.mkdir(parents=True, exist_ok=True)
    (folder / name).write_text("".join(json.dumps(r) + "\n" for r in recs), encoding="utf-8")


APP = {"app_commit": "a", "kernel_commit": "k", "vocab_version": "0.23"}
CREATED = {"session_id": "s1", "driver": "d", "workspace_shape": "sandbox"}
OPENED = {"session_id": "s1", "name": None, "driver": "d"}
LAUNCH: dict[str, list[tuple[str, str, dict[str, object], int | None, int | None]]] = {
    "main": [
        ("APP_BOOTED", "00.000", APP, None, None),
        ("SERVER_SPAWNED", "00.100", {"pid": 1, "packaged": False}, None, None),
        ("WINDOW_OPENED", "00.300", {"cause": "boot"}, 1, None),
    ],
    "server": [
        ("SERVER_STARTED", "00.050", {"port": 9}, None, None),
        ("SESSION_CREATED", "02.000", CREATED, None, None),
        ("TURN_ACCEPTED", "04.000", {"session_id": "s1", "turn_index": 0}, None, None),
    ],
    "window": [
        ("WINDOW_BOOTED", "00.200", {"vocab_version": "0.23"}, 1, None),
        ("SESSION_OPEN_ACKED", "01.000", OPENED, 1, 1),
        ("TURN_ACK", "03.000", {"session_id": "s1"}, 1, 1),
        ("TRANSCRIPT_ROW_DRAWN", "03.100", {"seq": 1, "kind": "ModelReply"}, 1, 1),
        ("TRANSCRIPT_ROW_DRAWN", "03.200", {"seq": 7, "kind": "ModelReply"}, 1, 1),
    ],
}
FILES = {"main": "main.jsonl", "server": "server.jsonl", "window": "window-1.jsonl"}


@pytest.fixture
def home(tmp_path: Path) -> Path:
    for process, rows in LAUNCH.items():
        records = [
            _rec(process, number, name, f"2026-11-08T10:00:{second}Z", payload, window_id, pane_id)
            for number, (name, second, payload, window_id, pane_id) in enumerate(rows)
        ]
        _write(tmp_path / "electron" / "logs" / "traces" / "b1", FILES[process], records)
    session = tmp_path / "sessions" / "s1"
    session.mkdir(parents=True)
    (session / "manifest.json").write_text(
        json.dumps({"session_id": "s1", "record_root": str(session / "record")}), encoding="utf-8"
    )
    return tmp_path


def test_merge_keeps_each_file_in_order_and_the_server_before_the_window(home: Path) -> None:
    records = read_trace.Launch(home / "electron" / "logs" / "traces" / "b1").records
    names = [record.name for record in records]
    assert names.index("SERVER_SPAWNED") < names.index("SERVER_STARTED")
    assert names.index("WINDOW_OPENED") < names.index("WINDOW_BOOTED")
    assert names.index("SESSION_CREATED") < names.index("SESSION_OPEN_ACKED")
    assert names.index("TURN_ACCEPTED") < names.index("TURN_ACK")
    for proc in ("main", "server", "window"):
        seqs = [record.proc_seq for record in records if record.process == proc]
        assert seqs == sorted(seqs)


def test_the_listing_joins_a_seq_to_the_kernel_record(
    home: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(
        read_trace,
        "read_record",
        lambda root, resolve_blobs=False: iter(
            [
                {"seq": 0, "kind": "UserMessage", "producer": None, "payload": {}},
                {"seq": 1, "kind": "ModelReply", "producer": "model", "payload": {"n": 1}},
            ]
        ),
    )
    assert read_trace.main(["--home", str(home), "--pane", "1"]) == 0
    out = capsys.readouterr().out
    assert out.startswith("## Signal Capture")
    assert "↳ kernel seq=1 ModelReply producer=model" in out
    assert "↳ kernel seq=7 not in the record of s1" in out
    assert "SERVER_STARTED" not in out


def _records_of(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        read_trace,
        "read_record",
        lambda root, resolve_blobs=False: iter(
            [{"seq": 1, "kind": "ModelReply", "producer": "model", "payload": {}}]
        ),
    )


def test_a_line_cut_short_is_skipped_and_counted(
    home: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _records_of(monkeypatch)
    main = home / "electron" / "logs" / "traces" / "b1" / "main.jsonl"
    with main.open("a", encoding="utf-8") as f:
        f.write('{"boot_id":"b1","process":"main","proc_seq":3,"na')
    assert read_trace.main(["--home", str(home)]) == 0
    out = capsys.readouterr().out
    assert "Unreadable lines (skipped): main.jsonl line 4" in out
    assert "WINDOW_OPENED" in out


def test_each_join_failure_says_which(
    home: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _records_of(monkeypatch)
    assert read_trace.main(["--home", str(home), "--pane", "1"]) == 0
    out = capsys.readouterr().out
    assert "↳ kernel seq=7 not in the record of s1 (the record at " in out
    assert "ends at seq 1)" in out
    (home / "sessions" / "s1" / "manifest.json").unlink()
    assert read_trace.main(["--home", str(home), "--pane", "1"]) == 0
    out = capsys.readouterr().out
    assert "↳ kernel seq=1 no manifest for session s1 at " in out

    def unreadable(root: str, *, resolve_blobs: bool = False) -> None:
        raise PermissionError(root)

    (home / "sessions" / "s1" / "manifest.json").write_text(
        json.dumps({"session_id": "s1", "record_root": "/r"}), encoding="utf-8"
    )
    monkeypatch.setattr(read_trace, "read_record", unreadable)
    assert read_trace.main(["--home", str(home), "--pane", "1"]) == 0
    out = capsys.readouterr().out
    assert "↳ kernel seq=1 the record of s1 at /r could not be read (PermissionError)" in out


def test_the_header_says_whether_the_launch_closed(
    home: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _records_of(monkeypatch)
    assert read_trace.main(["--home", str(home)]) == 0
    out = capsys.readouterr().out
    assert "Closed: no; main's last record is WINDOW_OPENED; no later launch" in out
    assert "Rule breaks: none" in out
    _write(
        home / "electron" / "logs" / "traces" / "b2",
        "main.jsonl",
        [
            _rec("main", 0, "APP_BOOTED", "2026-11-08T11:00:00.000Z", {}),
            _rec(
                "main",
                1,
                "INVARIANT_BROKEN",
                "2026-11-08T11:00:00.001Z",
                {"rule": "S2", "context": {}},
            ),
            _rec("main", 2, "APP_QUIT_COMPLETED", "2026-11-08T11:00:01.000Z", {}),
        ],
    )
    assert read_trace.main(["--home", str(home), "--boot", "b1"]) == 0
    assert (
        "a later launch (b2) is in the folder, so this one ended without closing (S2 broken)"
        in capsys.readouterr().out
    )
    assert read_trace.main(["--home", str(home)]) == 0
    out = capsys.readouterr().out
    assert "Closed: yes" in out and "Rule breaks: S2 1" in out
