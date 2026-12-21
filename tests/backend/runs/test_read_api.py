# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""End-to-end tests for the substrate-ui read-API server — the seam, exercised for REAL.

Starts the actual server on an ephemeral port in a thread, hits it over HTTP with urllib, and
asserts the JSON it serves matches the runtime's own projections (the seam serves
`substrate.api` faithfully — no distortion, no invented data). This is the production data
contract under test; it runs under `npm run test:py`.
"""

from __future__ import annotations

import json
import shutil
from collections.abc import Iterator
from pathlib import Path
from urllib.request import urlopen

import pytest
from support.serving import call  # noqa: E402
from substrate import run_graph  # noqa: E402

import server  # noqa: E402  the module under test
from topologies.session.model_drivers.cli_versions import VersionTree  # noqa: E402
from topologies.session.model_drivers.driver import ModelFamily, ModelPin  # noqa: E402
from topologies.session.session_management import state_folders  # noqa: E402
from backend.applications.one_shot_runs import ApplicationRun  # noqa: E402
from urllib.request import Request
import time
import threading
import subprocess
from topologies.session.workspace_access import git_rules as workspace
import io
import urllib.request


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


def _finished(base: str, name: str) -> dict:
    deadline = time.monotonic() + 30
    while True:
        g = get(base, f"/api/records/{name}/run_graph")
        if g["status"] != "incomplete" or time.monotonic() > deadline:
            return g
        time.sleep(0.05)


def _topology_run(app: server.App, base: str, *, await_completion: bool = True) -> dict:

    app.applications.load()
    return post_json(
        base,
        "/api/topology/best_of_n_verified/run",
        {
            "inputs": {
                "task": "double 3",
                "drafter_model": "deterministic",
                "verify_model": "deterministic",
                "n": 2,
                "max_rounds": 1,
            },
            "await_completion": await_completion,
        },
    )


def test_run_graph_reports_server_authoritative_liveness(
    app: server.App, base: str, monkeypatch
) -> None:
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


def test_session_worktree_isolates_a_session_on_a_branch(tmp_path, monkeypatch) -> None:
    _sb = tmp_path / "sessions"
    monkeypatch.setattr(state_folders, "sessions_base", lambda: _sb)
    repo = tmp_path / "repo"
    repo.mkdir()
    for cmd in (
        ["git", "init", "-q", str(repo)],
        ["git", "-C", str(repo), "config", "user.email", "t@t"],
        ["git", "-C", str(repo), "config", "user.name", "t"],
    ):
        subprocess.run(cmd, check=True)
    (repo / "a.txt").write_text("hello")
    subprocess.run(["git", "-C", str(repo), "add", "-A"], check=True)
    subprocess.run(["git", "-C", str(repo), "commit", "-qm", "init"], check=True)

    branch = "substrate/sess-abc"
    wt = workspace.make_worktree(repo, branch, _sb / "wt" / "sess-abc")
    assert wt.is_dir() and (wt / "a.txt").read_text() == "hello"
    head = subprocess.run(
        ["git", "-C", str(wt), "rev-parse", "--abbrev-ref", "HEAD"],
        capture_output=True,
        text=True,
    ).stdout.strip()
    assert head == "substrate/sess-abc"
    assert workspace.make_worktree(repo, branch, _sb / "wt" / "sess-abc") == wt
    (wt / "a.txt").write_text("changed")
    (wt / "new.py").write_text("print('hi')\n")
    d = workspace.session_worktree_diff(wt)
    assert "a.txt" in d["diff"] and "new.py" in d["diff"]
    assert any("new.py" in f for f in d["files"])
    with pytest.raises(ValueError, match="not a git repo"):
        workspace.make_worktree(tmp_path / "notarepo", "b", _sb / "wt" / "s")


def test_models_endpoint_lists_drivers_with_a_default(
    app: server.App, base: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    real_urlopen = urllib.request.urlopen

    def fake_urlopen(req: object, *a: object, **k: object) -> object:
        url = req if isinstance(req, str) else getattr(req, "full_url", "")
        if str(url).startswith("http://localhost:11434/"):
            return io.BytesIO(b'{"models":[{"name":"llama3:8b"},{"name":"kimi-k2.7-code:cloud"}]}')
        return real_urlopen(req, *a, **k)  # type: ignore[arg-type]

    monkeypatch.setattr(urllib.request, "urlopen", fake_urlopen)
    monkeypatch.setattr(
        shutil, "which", lambda cmd, *a, **k: "/bin/x" if cmd == "cursor-agent" else None
    )
    auto = ModelFamily("auto", "Auto", "auto", (ModelPin("auto", "auto", ("--model", "auto")),))
    monkeypatch.setattr(
        app.cli_versions, "probe", lambda name: VersionTree((auto,), "auto", "curated")
    )

    d = get(base, "/api/models")
    assert d["cli"] == ["cursor-agent"]
    assert d["models"] == ["kimi-k2.7-code:cloud", "llama3:8b", "cursor-agent", "deterministic"]
    assert (d["ollama_cloud"], d["ollama_local"]) == (["kimi-k2.7-code:cloud"], ["llama3:8b"])
    assert d["default"] == "kimi-k2.7-code:cloud", "a verified-agentic cloud tag wins the default"
    assert set(d["cli_versions"]) == {"cursor-agent"}


def test_static_index_is_served(base: str) -> None:
    with urlopen(base + "/", timeout=10) as r:
        body = r.read().decode()
    assert "<title>substrate · reveal</title>" in body


def test_the_page_answers_at_both_its_addresses(base: str) -> None:
    with urlopen(base + "/", timeout=10) as root, urlopen(base + "/reveal.html", timeout=10) as old:
        assert old.read() == root.read()
        assert old.headers["Content-Type"] == "text/html"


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
