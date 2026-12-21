# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks the record routes over HTTP: each serves what substrate reads from the record, the run of
an application is listed with its real status, and a clear keeps the demos."""

from __future__ import annotations

import json
import shutil
import threading
from collections.abc import Iterator
from pathlib import Path
from typing import Any
from urllib.request import Request, urlopen

import pytest
import server
from substrate import run_graph
from support.serving import call

from backend.applications.one_shot_runs import ApplicationRun
from topologies.session.session_management import state_folders


CODE_REVIEW_RECORD = (
    Path(__file__).resolve().parents[2]
    / "fixtures"
    / "pattern_records"
    / "code_review"
    / "ci_mode.record"
)

OLD_SESSION_RECORD = (
    Path(__file__).resolve().parents[3]
    / "harness"
    / "fixtures"
    / "golden_master"
    / "records"
    / "scripted-session"
    / "record"
)


@pytest.fixture(autouse=True)
def _code_review_record() -> Iterator[None]:
    runs = state_folders.runs_dir()
    runs.mkdir(parents=True, exist_ok=True)
    target = runs / "code_review.record"
    shutil.copytree(CODE_REVIEW_RECORD, target)
    yield
    shutil.rmtree(target, ignore_errors=True)


def get(base: str, path: str) -> object:
    with urlopen(base + path, timeout=10) as r:
        return json.load(r)


def post(base: str, path: str) -> object:
    with urlopen(Request(base + path, method="POST"), timeout=30) as r:
        return json.load(r)


def post_json(base: str, path: str, body: object) -> object:
    req = Request(
        base + path,
        data=json.dumps(body).encode(),
        method="POST",
        headers={"Content-Type": "application/json"},
    )
    with urlopen(req, timeout=30) as r:
        return json.load(r)


def test_records_index_carries_real_run_level_status(base: str) -> None:
    recs = get(base, "/api/records")
    names = {r["name"] for r in recs}
    assert "code_review" in names
    cr = next(r for r in recs if r["name"] == "code_review")
    assert cr["status"] == "finalised"
    assert cr["application_events"]["CritiquePosted"] == 3
    assert cr["producers_failed"] == 0


def test_run_graph_endpoint_matches_the_projection(base: str) -> None:
    served = get(base, "/api/records/code_review/run_graph")
    direct = run_graph(CODE_REVIEW_RECORD)
    assert served["status"] == direct.status == "finalised"
    assert len(served["instances"]) == len(direct.instances) == 6
    judge = next(i for i in served["instances"] if i["kind"] == "judge")
    assert judge["fired_seq"] is not None and judge["fired_seq"] < judge["started_seq"]
    assert judge["trigger_id"] == "adjudicate"
    assert sum(1 for i in served["instances"] if i["status"] == "cancelled") == 2


def test_topology_graph_endpoint_nodes_and_edges(base: str) -> None:
    g = get(base, "/api/records/code_review/topology_graph")
    assert any(p["kind"] == "reviewer-security" and p["is_initial"] for p in g["producers"])
    assert any(p["kind"] == "judge" and not p["is_initial"] for p in g["producers"])
    adj = next(t for t in g["triggers"] if t["id"] == "adjudicate")
    assert adj["starts"] == "judge" and adj["on"] == ["CritiquePosted"]
    assert g["outside"] == [] and g["exports"] == [] and isinstance(g["config"], dict)


def test_summary_endpoint_is_honest(base: str) -> None:
    s = get(base, "/api/records/code_review/summary")
    assert s["finalised"] is True and s["producers_failed"] == 0
    assert s["application_events"]["VerdictRendered"] == 1


def test_explain_endpoint_serves_provenance(base: str) -> None:
    rg = get(base, "/api/records/code_review/run_graph")
    judge = next(i for i in rg["instances"] if i["kind"] == "judge")
    prov = get(base, f"/api/records/code_review/explain/{judge['instance']}")
    assert prov["explanation"]["kind"] == "judge"
    assert prov["explanation"]["trigger_id"] == "adjudicate"
    assert any(a["kind"] == "judge" for a in prov["ancestry"])


def test_full_record_endpoint_has_events_and_manifest(base: str) -> None:
    full = get(base, "/api/records/code_review")
    assert full["status"] == "finalised"
    assert full["events"][0]["kind"] == "substrate.RunStarted"
    assert full["manifest"] is not None and "producer_kinds" in full["manifest"]


def test_failure_statuses_serialize_over_the_wire(base: str) -> None:
    failed = get(base, "/api/records/demo_failed/run_graph")
    assert failed["status"] == "failed" and failed["final_reason"] == "view_failure"
    paused = get(base, "/api/records/demo_paused/run_graph")
    assert paused["status"] == "paused" and paused["paused_on"] == "HumanApproval"
    broken = get(base, "/api/records/demo_broken/run_graph")
    assert broken["status"] == "finalised"
    assert get(base, "/api/records/demo_broken/summary")["producers_failed"] == 1


def test_diff_endpoint_first_divergence(base: str) -> None:
    assert get(base, "/api/diff?a=demo_diff_a&b=demo_diff_a")["equivalent"] is True
    div = get(base, "/api/diff?a=demo_diff_a&b=demo_diff_b")
    assert div["equivalent"] is False
    assert div["divergence"]["seq"] == 5 and div["divergence"]["kind_a"] == "Num"
    assert div["divergence"]["hash_a"] != div["divergence"]["hash_b"]
    cross = get(base, "/api/diff?a=code_review&b=demo_solo_chat")
    assert cross["equivalent"] is False
    assert (
        cross["divergence"]["seq"] == 0 and cross["divergence"]["kind_a"] == "substrate.RunStarted"
    )


@pytest.fixture
def baseline_of_an_old_run() -> Iterator[dict[str, str]]:
    record = state_folders.runs_dir() / "old_run.record"
    record.mkdir()
    shutil.copy(OLD_SESSION_RECORD / "manifest.json", record)
    segment = "events-000001.open.jsonl"
    with (OLD_SESSION_RECORD / segment).open(encoding="utf-8") as events:
        run_started = events.readline()
    (record / segment).write_text(run_started, encoding="utf-8")
    yield json.loads(run_started)["payload"]["baseline"]
    shutil.rmtree(record)


@pytest.mark.parametrize("projection", ["io", "topology_graph"])
def test_the_baseline_of_an_old_run_is_served(
    base: str, baseline_of_an_old_run: dict[str, str], projection: str
) -> None:
    shown = get(base, f"/api/records/old_run/{projection}")
    assert baseline_of_an_old_run["date"] == "2026-12-05"
    assert shown["baseline"] == baseline_of_an_old_run


def test_io_endpoint_derives_input_and_outputs(base: str) -> None:
    solo = get(base, "/api/records/demo_solo_chat/io")
    assert solo["input"]["prompt"].startswith("Summarize")
    assert [o["kind"] for o in solo["outputs"]] == ["Message"]
    cr = get(base, "/api/records/code_review/io")
    assert cr["input"] is None
    assert [o["kind"] for o in cr["outputs"]] == [
        "ModelUsage",
        "CritiquePosted",
        "ModelUsage",
        "CritiquePosted",
        "ModelUsage",
        "CritiquePosted",
        "ModelUsage",
        "VerdictRendered",
    ]
    assert all("seq" in o for o in cr["outputs"])


def test_unknown_record_is_404(base: str) -> None:
    assert call("GET", base + "/api/records/does_not_exist/run_graph")[0] == 404


def _topology_run(app: server.App, base: str) -> dict[str, Any]:
    app.applications.load()
    inputs = {
        "task": "double 3",
        "drafter_model": "deterministic",
        "verify_model": "deterministic",
        "n": 2,
        "max_rounds": 1,
    }
    run = post_json(
        base,
        "/api/topology/best_of_n_verified/run",
        {"inputs": inputs, "await_completion": True},
    )
    assert isinstance(run, dict)
    return run


def test_run_graph_reports_server_authoritative_liveness(app: server.App, base: str) -> None:
    done = _topology_run(app, base)
    name = Path(done["record_root"]).stem
    release = threading.Event()
    run = ApplicationRun(name, "best_of_n_verified", Path(done["record_root"]), started_at=0.0)
    writer = threading.Thread(target=lambda: (release.wait(), run.close()), daemon=True)
    writer.start()
    app.one_shot_runs.register(run)
    assert get(base, f"/api/records/{name}/run_graph")["live"] is True
    release.set()
    writer.join(timeout=5)
    assert get(base, f"/api/records/{name}/run_graph")["live"] is False
    assert get(base, "/api/records/code_review/run_graph")["live"] is False
    torn = get(base, "/api/records/demo_torn/run_graph")
    assert torn["status"] == "incomplete" and torn["live"] is False


def test_one_shot_runs_are_records_with_their_real_status(app: server.App, base: str) -> None:
    done = _topology_run(app, base)
    name = Path(done["record_root"]).stem
    assert done["record_root"].endswith(".record")
    assert name in {r["name"] for r in get(base, "/api/records")}
    graph = get(base, f"/api/records/{name}/run_graph")
    assert done["status"] == graph["status"]


def test_clear_runs_prunes_generated_runs_but_keeps_demos_and_fixtures(
    app: server.App, base: str
) -> None:
    demos_before = {r["name"] for r in get(base, "/api/records") if r["source"] == "demo"}
    generated = Path(_topology_run(app, base)["record_root"]).stem
    assert generated.startswith("s_topo_")
    res = post(base, "/api/runs/clear")
    assert res["removed"] >= 1
    names_after = {r["name"] for r in get(base, "/api/records")}
    assert generated not in names_after
    assert demos_before <= names_after
    assert "demo_failed" in names_after and "code_review" in names_after
