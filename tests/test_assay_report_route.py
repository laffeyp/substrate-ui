# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""`GET /api/assay/<name>` serves the report file the research wrote beside the cells file, read
through `substrate.assay_format.read_report`, and answers a cells file with no report file as a
missing assay (404). The daemon does not import `research`."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace

import pytest

from daemon.runs.routes_records import assay_get
from substrate.assay_format import ReportFile, report_path, write_report


class _Answer:
    """The part of `Exchange` that `assay_get` uses: the app's cache and the JSON answer."""

    def __init__(self) -> None:
        self.app = SimpleNamespace(assay_cache={})
        self.body: object = None
        self.code = 0

    def json(self, payload: object, code: int = 200) -> None:
        self.body, self.code = payload, code


def test_assay_get_serves_the_report_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("BENCH_RESULTS", str(tmp_path))
    cells = tmp_path / "coding_cells.jsonl"
    cells.write_text("")
    stored = ReportFile(meta={"margin": 0.1, "_provenance": "verified"}, report={"suite": "coding"})
    write_report(cells, stored)
    assert report_path(cells) == tmp_path / "coding_cells.report.json"
    answer = _Answer()
    assay_get(answer, "coding_cells")  # type: ignore[arg-type]
    assert answer.code == 200
    assert answer.body == {
        "name": "coding_cells",
        "meta": stored["meta"],
        "report": stored["report"],
    }


def test_assay_get_answers_a_cells_file_without_a_report_as_missing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("BENCH_RESULTS", str(tmp_path))
    (tmp_path / "coding_cells.jsonl").write_text("")
    answer = _Answer()
    assay_get(answer, "coding_cells")  # type: ignore[arg-type]
    assert answer.code == 404
    assert answer.body == {"error": "no assay 'coding_cells'"}
