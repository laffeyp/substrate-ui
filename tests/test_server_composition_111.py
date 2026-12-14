# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""UI sprint 111: server configuration has one source, and what a session is created with reaches
it.

Each test is one lens-audit finding:
- F316 / N004: a session's role prompt reaches its record, resolved against its own workspace;
- F305: a failed Ollama capability probe is not cached for the life of the process;
- F063: the server's default address is the one the CLI's TCP fallback dials;
- F307: the curated Claude catalog defaults to the current Claude 5 models;
- F341: the demo-record generator has no default output directory.
"""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

import pytest
from _serving import call, serving  # noqa: E402
from substrate_boundary import api
from substrate_boundary import daemon_client

import server  # noqa: E402
from orchestration import state_folders  # noqa: E402
from orchestration.drivers import cli_catalog  # noqa: E402

REPO = Path(__file__).resolve().parent.parent


@pytest.fixture
def app(tmp_path: Path) -> server.App:
    return server.App(tmp_path / "sessions")


@pytest.fixture
def base(app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> str:
    monkeypatch.setattr(state_folders, "sessions_base", lambda: tmp_path / "sessions")
    with serving(app) as url:
        yield url


def test_a_workspace_role_prompt_rides_the_record(
    app: server.App, base: str, tmp_path: Path
) -> None:
    ws = tmp_path / "ws"
    (ws / ".substrate" / "prompts").mkdir(parents=True)
    prompt = ws / ".substrate" / "prompts" / "auditor.md"
    prompt.write_text("You audit ledgers.\n")
    status, created = call(
        "POST",
        base + "/api/session",
        {"driver": "deterministic", "workspace": str(ws), "role": "auditor"},
    )
    assert status == 200, created
    sid = created["session_id"]
    status, turn = call("POST", base + f"/api/session/{sid}/turn", {"text": "hello"})
    assert status == 200, turn
    manifest = app.sessions.catalog.get(sid)
    fragments = [
        e["payload"]
        for e in api.read_record(Path(manifest.record_root), resolve_blobs=True)
        if e["kind"] == "PromptFragment" and e["payload"]["source"] == "role"
    ]
    assert len(fragments) == 1, "the role producer never ran"
    assert fragments[0]["text"] == "You audit ledgers.\n"
    assert fragments[0]["provenance"]["resolved_from"] == str(prompt)


def test_a_role_only_in_the_server_cwd_is_refused(
    base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    cwd = tmp_path / "server-cwd"
    (cwd / ".substrate" / "prompts").mkdir(parents=True)
    (cwd / ".substrate" / "prompts" / "cwd-only.md").write_text("from the server cwd\n")
    monkeypatch.chdir(cwd)
    ws = tmp_path / "ws"
    ws.mkdir()
    status, body = call(
        "POST",
        base + "/api/session",
        {"driver": "deterministic", "workspace": str(ws), "role": "cwd-only"},
    )
    assert status == 400, body


def test_a_failed_thinking_probe_is_not_cached(
    app: server.App, monkeypatch: pytest.MonkeyPatch
) -> None:
    import urllib.request

    attempts: list[object] = []

    def unreachable(*_a: object, **_k: object) -> object:
        attempts.append(_a)
        raise OSError("connection refused")

    monkeypatch.setattr(urllib.request, "urlopen", unreachable)
    assert app.ollama_probe.supports_thinking("probe-test:1b") is True
    assert app.ollama_probe.supports_thinking("probe-test:1b") is True
    assert len(attempts) == 2


def test_the_default_address_is_the_cli_fallback(monkeypatch: pytest.MonkeyPatch) -> None:
    assert (server.HOST, server.PORT) == daemon_client.tcp_host_port()
    env = {"SUBSTRATE_DAEMON_HOST": "127.0.0.1", "SUBSTRATE_DAEMON_PORT": "9123"}
    out = subprocess.run(
        [sys.executable, "-c", "import server; print(server.HOST, server.PORT)"],
        cwd=REPO,
        env={**__import__("os").environ, **env},
        capture_output=True,
        text=True,
        check=True,
    ).stdout.split()
    assert out == ["127.0.0.1", "9123"]


def test_the_claude_catalog_defaults_to_the_current_models() -> None:
    families = {f["id"]: f for f in cli_catalog.KNOWN_CLI_ADAPTERS["claude"]["versions"]}
    for family, model in (("opus", "claude-opus-5-5"), ("sonnet", "claude-sonnet-5-5")):
        pin = families[family]["default_pin"]
        flags = {p["id"]: p["flag"] for p in families[family]["pins"]}
        assert flags[pin] == ["--model", model]


def test_demo_records_need_an_explicit_directory() -> None:
    proc = subprocess.run(
        [sys.executable, str(REPO / "gen_demo_records.py")],
        cwd=REPO,
        capture_output=True,
        text=True,
    )
    assert proc.returncode != 0
    assert "usage: gen_demo_records.py <runs-dir>" in proc.stderr


def test_the_agent_bridge_refuses_an_unknown_model(app: server.App, base: str) -> None:
    status, body = call("POST", base + "/api/agent?model=codex-typo&task=hi")
    assert status == 400, body
    assert "unknown model 'codex-typo'" in body["error"]
    assert app.sessions.catalog.list_all() == []
    status, body = call("POST", base + "/api/agent?model=deterministic&task=hi")
    assert status == 200, body


def test_two_apps_share_no_state(tmp_path: Path) -> None:
    one = server.App(tmp_path / "one")
    two = server.App(tmp_path / "two")
    assert one.sessions.turn_queue is not two.sessions.turn_queue
    assert one.responders.context_cache is not two.responders.context_cache
    assert one.background_work.tasks is not two.background_work.tasks
    assert one.background_work.runs is not two.background_work.runs
    assert one.cli_pty_sessions is not two.cli_pty_sessions
    assert one.assay_cache is not two.assay_cache
    assert one.program_stop is not two.program_stop
    with serving(one) as url_one, serving(two) as url_two:
        status, created = call("POST", url_one + "/api/session", {"driver": "deterministic"})
        assert status == 200, created
        assert [m.session_id for m in one.sessions.catalog.list_all()] == [created["session_id"]]
        assert two.sessions.catalog.list_all() == []
        status, listed = call("GET", url_two + "/api/session")
        assert status == 200 and created["session_id"] not in str(listed)
