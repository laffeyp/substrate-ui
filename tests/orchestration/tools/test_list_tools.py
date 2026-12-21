# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The list_records, list_topologies, list_applications and list_sessions tools."""

from __future__ import annotations

import json
import time
from pathlib import Path

import pytest

from topologies.session.session_tools.listings import make_list_applications
from topologies.session.session_tools.listings import make_list_records
from topologies.session.session_tools.listings import make_list_sessions
from topologies.session.session_tools.listings import make_list_topologies
from substrate_testing.tool_arguments import run_decoded


class _StubManifest:
    def __init__(
        self,
        session_id: str,
        name: str,
        driver: str,
        workspace: str,
        status: str,
    ) -> None:
        self.session_id = session_id
        self.name = name
        self.driver = driver
        self.workspace = workspace
        self.status = status


class _StubRegistry:
    def __init__(self, manifests: list[_StubManifest]) -> None:
        self._manifests = manifests

    def list_all(self) -> list[_StubManifest]:
        return list(self._manifests)


def test_list_topologies_returns_the_application_names() -> None:
    from backend.applications.catalog import load_manifests

    names = sorted(load_manifests())
    out = run_decoded(make_list_topologies(names), [{}])
    assert out == {"topologies": names}
    assert "code_review" in out["topologies"]


def test_list_applications_returns_shipped_specs() -> None:
    from backend.applications.catalog import load_manifests

    tool = make_list_applications(load_manifests())
    out = run_decoded(tool, [{}])
    names = {entry["name"] for entry in out["applications"]}
    assert {"code_review", "best_of_n_verified", "research_sweep", "daily", "pair_coding"} <= names


def test_list_sessions_buckets_live_and_parked() -> None:
    registry = _StubRegistry(
        [
            _StubManifest("s_a", "alpha", "det", "/tmp/a", "running"),
            _StubManifest("s_b", "beta", "det", "/tmp/b", "parked"),
            _StubManifest("s_c", "gamma", "det", "/tmp/c", "ended"),
        ]
    )
    tool = make_list_sessions(registry)
    out = run_decoded(tool, [{}])
    assert [entry["session_id"] for entry in out["live"]] == ["s_a"]
    assert [entry["session_id"] for entry in out["parked"]] == ["s_b"]


def test_list_records_walks_sessions_directory(tmp_path: Path) -> None:
    for idx, sid in enumerate(("s_old", "s_new")):
        session_dir = tmp_path / sid
        session_dir.mkdir()
        (session_dir / "manifest.json").write_text(
            json.dumps(
                {
                    "session_id": sid,
                    "name": sid,
                    "status": "parked",
                    "created_at": 1000.0 + idx * 10.0,
                }
            ),
            encoding="utf-8",
        )
    tool = make_list_records(tmp_path)
    out = run_decoded(tool, [{"limit": 20}])
    session_ids = [row["session_id"] for row in out["records"]]
    assert session_ids == ["s_new", "s_old"]


def test_list_records_status_filter(tmp_path: Path) -> None:
    for sid, status in (("s_a", "parked"), ("s_b", "ended"), ("s_c", "parked")):
        session_dir = tmp_path / sid
        session_dir.mkdir()
        (session_dir / "manifest.json").write_text(
            json.dumps({"session_id": sid, "status": status, "created_at": time.time()}),
            encoding="utf-8",
        )
    tool = make_list_records(tmp_path)
    out = run_decoded(tool, [{"status": "parked"}])
    assert {row["session_id"] for row in out["records"]} == {"s_a", "s_c"}


def test_list_records_limit_caps_result(tmp_path: Path) -> None:
    for idx in range(30):
        session_dir = tmp_path / f"s_{idx:03d}"
        session_dir.mkdir()
        (session_dir / "manifest.json").write_text(
            json.dumps(
                {"session_id": session_dir.name, "status": "parked", "created_at": float(idx)}
            ),
            encoding="utf-8",
        )
    tool = make_list_records(tmp_path)
    out = run_decoded(tool, [{}])
    assert len(out["records"]) == 20
    assert out["records"][0]["session_id"] == "s_029"


def test_list_tool_schemas_declared() -> None:
    assert make_list_records(Path("/tmp")).schema is not None
    assert make_list_topologies([]).schema is not None
    assert make_list_applications({}).schema is not None
    assert make_list_sessions(_StubRegistry([])).schema is not None


def test_missing_records_root_returns_empty(tmp_path: Path) -> None:
    tool = make_list_records(tmp_path / "does-not-exist")
    out = run_decoded(tool, [{}])
    assert out == {"records": [], "count": 0}


def _write_manifest(root: Path, session_id: str, text: str) -> None:
    (root / session_id).mkdir()
    (root / session_id / "manifest.json").write_text(text, encoding="utf-8")


def test_a_record_of_another_status_is_passed_over_before_its_time_is_read(tmp_path: Path) -> None:
    _write_manifest(tmp_path, "s_ended", '{"created_at": "soon", "status": "ended"}')

    listed = run_decoded(make_list_records(tmp_path), [{"status": "parked", "since_ts": 1}])

    assert listed["count"] == 0


def test_a_manifest_that_cannot_be_read_is_left_out(tmp_path: Path) -> None:
    _write_manifest(tmp_path, "s_torn", '{"status": ')
    _write_manifest(tmp_path, "s_whole", '{"status": "parked"}')

    listed = run_decoded(make_list_records(tmp_path), [{}])

    assert [row["session_id"] for row in listed["records"]] == ["s_whole"]


def test_a_manifest_that_holds_null_fails_the_call(tmp_path: Path) -> None:
    _write_manifest(tmp_path, "s_null", "null")

    with pytest.raises(AttributeError, match="'NoneType' object has no attribute 'get'"):
        run_decoded(make_list_records(tmp_path), [{}])
