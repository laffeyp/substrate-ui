# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What the record routes answer to a name they do not know, and how the assays are listed."""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from support.serving import call, serving

import server


@pytest.fixture
def base() -> Iterator[str]:
    with serving(server.App()) as url:
        yield url


@pytest.fixture
def record(base: str, tmp_path: Path) -> str:
    asked = {"driver": "deterministic", "workspace": str(tmp_path / "workspace")}
    session_id = str(call("POST", f"{base}/api/session", asked)[1]["session_id"])
    assert call("POST", f"{base}/api/session/{session_id}/turn", {"text": "hello"})[0] == 200
    return session_id


def test_a_record_is_given_whole_by_its_name(base: str, record: str) -> None:
    status, answer = call("GET", f"{base}/api/records/{record}")
    assert status == 200
    assert list(answer) == ["name", "status", "events", "manifest"]
    assert answer["name"] == record
    assert answer["manifest"] == answer["events"][0]["payload"]["topology"]


def test_a_record_and_its_parts_are_refused_by_name(base: str, record: str) -> None:
    records = f"{base}/api/records"
    assert call("GET", f"{records}/absent") == (404, {"error": "no record 'absent'"})
    for part in ("colour", "explain"):
        refusal = {"error": f"unknown projection {part!r}"}
        assert call("GET", f"{records}/{record}/{part}") == (404, refusal)
    status, answer = call("GET", f"{records}/{record}/explain/nobody")
    assert status == 404 and "nobody" in answer["error"]
    assert call("GET", f"{base}/api/diff?a={record}&b=absent") == (
        404,
        {"error": f"unknown record(s): {record!r} / 'absent'"},
    )


def test_a_records_run_graph_says_whether_it_is_live(base: str, record: str) -> None:
    status, graph = call("GET", f"{base}/api/records/{record}/run_graph")
    assert (status, graph["live"]) == (200, False)


def test_the_assays_are_listed_and_a_broken_one_has_no_figures(
    base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    figures: dict[str, Any] = {
        "config_fp": "f1",
        "strong_model": "large",
        "weak_models": ["small"],
        "margin": 0.1,
        "trials": 3,
    }
    (tmp_path / "good.meta.json").write_text(json.dumps(figures))
    (tmp_path / "good.jsonl").write_text('{"arm": "b"}\n{"arm": "a"}\n{"arm": "b"}\n')
    (tmp_path / "broken.jsonl").write_text("not json\n")
    monkeypatch.setenv("BENCH_RESULTS", str(tmp_path))
    status, [broken, good] = call("GET", f"{base}/api/assays")
    assert status == 200
    assert good == {
        "name": "good",
        "fingerprint": "f1",
        "strong_model": "large",
        "weak_models": ["small"],
        "margin": 0.1,
        "trials": 3,
        "n_cells": 3,
        "arms": ["a", "b"],
    }
    assert broken["name"] == "broken"
    assert (broken["n_cells"], broken["arms"], broken["fingerprint"]) == (0, [], None)


def test_there_are_no_assays_without_their_folder(
    base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("BENCH_RESULTS", str(tmp_path / "absent"))
    assert call("GET", f"{base}/api/assays") == (200, [])
    assert call("GET", f"{base}/api/assay/x") == (404, {"error": "no assay 'x'"})
