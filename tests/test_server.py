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
from pathlib import Path
from urllib.request import urlopen

import pytest
from _serving import call, serving  # noqa: E402
from substrate_boundary import api  # noqa: E402
from substrate_boundary import bundled  # noqa: E402

import server  # noqa: E402  the module under test
from orchestration import state_folders  # noqa: E402
from daemon.drivers import cli_versions  # noqa: E402
from daemon.runs import records  # noqa: E402


@pytest.fixture
def base(app: server.App) -> object:
    with serving(app) as base:
        yield base


def get(base: str, path: str) -> object:
    with urlopen(base + path, timeout=10) as r:
        return json.load(r)


def post(base: str, path: str) -> object:
    from urllib.request import Request

    with urlopen(Request(base + path, method="POST"), timeout=30) as r:
        return json.load(r)


def post_json(base: str, path: str, body: object) -> object:
    from urllib.request import Request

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
    assert {"code_review", "debate", "natural_conversation"} <= names
    cr = next(r for r in recs if r["name"] == "code_review")
    assert cr["status"] == "finalised"
    assert cr["application_events"]["CritiquePosted"] == 3
    assert cr["producers_failed"] == 0


def test_run_graph_endpoint_matches_the_projection(base: str) -> None:
    served = get(base, "/api/records/code_review/run_graph")
    direct = api.run_graph(bundled.record_path("code_review"))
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
    cross = get(base, "/api/diff?a=code_review&b=debate")
    assert cross["equivalent"] is False
    assert (
        cross["divergence"]["seq"] == 0 and cross["divergence"]["kind_a"] == "substrate.RunStarted"
    )


def test_io_endpoint_derives_input_and_outputs(base: str) -> None:
    solo = get(base, "/api/records/demo_solo_chat/io")
    assert solo["input"]["prompt"].startswith("Summarize")
    assert solo["baseline"] == {"dataset": "q3_incidents", "seed": 42}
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
    import time

    deadline = time.monotonic() + 30
    while True:
        g = get(base, f"/api/records/{name}/run_graph")
        if g["status"] != "incomplete" or time.monotonic() > deadline:
            return g
        time.sleep(0.05)


def _topology_run(app: server.App, base: str, await_completion: bool = True) -> dict:
    from substrate_boundary import load_manifests

    app.applications = load_manifests()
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
    import threading

    done = _topology_run(app, base)
    name = Path(done["record_root"]).stem
    release = threading.Event()
    writer = threading.Thread(target=release.wait, daemon=True)
    writer.start()
    monkeypatch.setitem(
        app.topology_runs,
        name,
        {"thread": writer, "started_at": 0.0, "record_root": done["record_root"]},
    )
    assert get(base, f"/api/records/{name}/run_graph")["live"] is True
    release.set()
    writer.join(timeout=5)
    assert get(base, f"/api/records/{name}/run_graph")["live"] is False
    assert get(base, "/api/records/code_review/run_graph")["live"] is False
    torn = get(base, "/api/records/demo_torn/run_graph")
    assert torn["status"] == "incomplete" and torn["live"] is False


def test_topology_runs_are_records_with_their_real_status(app: server.App, base: str) -> None:
    done = _topology_run(app, base)
    name = Path(done["record_root"]).stem
    assert done["record_root"].endswith(".record")
    assert name in {r["name"] for r in get(base, "/api/records")}
    graph = get(base, f"/api/records/{name}/run_graph")
    assert done["status"] == graph["status"]


def test_session_worktree_isolates_a_session_on_a_branch(tmp_path, monkeypatch) -> None:
    import subprocess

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

    from substrate_boundary import workspace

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
    d = records.session_worktree_diff(wt)
    assert "a.txt" in d["diff"] and "new.py" in d["diff"]
    assert any("new.py" in f for f in d["files"])
    import pytest as _pytest

    with _pytest.raises(ValueError, match="not a git repo"):
        workspace.make_worktree(tmp_path / "notarepo", "b", _sb / "wt" / "s")


def test_models_endpoint_lists_drivers_with_a_default(
    base: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    import io
    import shutil
    import urllib.request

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
    monkeypatch.setattr(
        cli_versions,
        "probe_cli_versions",
        lambda app, name: {
            "families": [{"family": "auto", "models": ["auto"]}],
            "source": "curated",
        },
    )

    d = get(base, "/api/models")
    assert d["cli"] == ["cursor-agent"]
    assert d["models"] == ["kimi-k2.7-code:cloud", "llama3:8b", "cursor-agent", "deterministic"]
    assert (d["ollama_cloud"], d["ollama_local"]) == (["kimi-k2.7-code:cloud"], ["llama3:8b"])
    assert d["default"] == "kimi-k2.7-code:cloud", "a verified-agentic cloud tag wins the default"
    assert set(d["cli_versions"]) == {"cursor-agent"}


def test_ui_imports_only_sanctioned_substrate_surfaces() -> None:
    import ast

    sanctioned = {
        "substrate.models",
        "substrate.topologies",
        "substrate.assay",
    }
    ui_root = Path(__file__).resolve().parent.parent
    sources = [
        p
        for p in [*sorted(ui_root.glob("*.py")), *sorted((ui_root / "scripts").glob("*.py"))]
        if not p.name.startswith("test_") and p.name != "substrate_boundary.py"
    ]
    assert sources, "no UI source files found to scan — the boundary test would be vacuous"
    offenders = []
    for py in sources:
        tree = ast.parse(py.read_text(), filename=str(py))
        for node in ast.walk(tree):
            mods: list[str] = []
            if isinstance(node, ast.ImportFrom) and node.module:
                mods = [node.module]
                if node.module == "substrate" or node.module.startswith("substrate."):
                    offenders += [
                        f"{py.name}: {node.module}.{a.name}"
                        for a in node.names
                        if a.name.startswith("_")
                    ]
            elif isinstance(node, ast.Import):
                mods = [a.name for a in node.names]
            for m in mods:
                if (m == "substrate" or m.startswith("substrate.")) and m != "substrate":
                    top2 = ".".join(m.split(".")[:2])
                    if top2 not in sanctioned:
                        offenders.append(f"{py.name}: {m}")
    assert not offenders, (
        f"UI reached past substrate's public surfaces into kernel internals: {offenders}"
    )


def test_static_index_is_served(base: str) -> None:
    with urlopen(base + "/", timeout=10) as r:
        body = r.read().decode()
    assert "<title>substrate · reveal</title>" in body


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
    assert "demo_failed" in names_after and "game_of_life" in names_after
