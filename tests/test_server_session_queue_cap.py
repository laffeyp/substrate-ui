# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 216 — per-session /turn queue cap.

The registry's `try_enqueue_turn` increments a per-session queued-turn
counter under a fast lock. The handler admits at most `turn_queue_cap`
callers; the (cap+1)th receives HTTP 429 immediately with the body shape
per TECH-SPEC §4:

    {"ok": false, "error": "session queue full",
     "queue_position": cap, "queue_cap": cap}

The refusal does NOT block on the per-session turn lock.

"""

from __future__ import annotations

import threading
import time
from pathlib import Path

import pytest
from _serving import call, serving  # noqa: E402

import server  # noqa: E402
from backend.sessions import lifecycle  # noqa: E402


@pytest.fixture
def app(tmp_path: Path) -> server.App:
    app = server.App()
    app.install_registry(tmp_path / "sessions", turn_queue_cap=3)
    return app


@pytest.fixture
def base_cap3(app: server.App) -> str:
    with serving(app) as base:
        yield base


def _post_json(url: str, body: dict, timeout: float = 60) -> tuple[int, dict]:
    status, payload = call("POST", url, body, timeout=timeout)
    return status, payload


def _create(base: str, workspace: Path, name: str) -> str:
    _s, body = _post_json(
        base + "/api/session",
        {"driver": "deterministic", "name": name, "workspace": str(workspace)},
    )
    return body["session_id"]


def test_over_cap_call_returns_429_without_blocking(
    app: server.App, base_cap3: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = _create(base_cap3, tmp_path / "wsp", "capped")
    real_turn_sync = app.sessions.dispatcher.turn_sync

    def _slow_turn_sync(session_id: str, *args, **kwargs):
        time.sleep(1.0)
        return real_turn_sync(session_id, *args, **kwargs)

    monkeypatch.setattr(app.sessions.dispatcher, "turn_sync", _slow_turn_sync)
    outcomes: list[tuple[int, dict]] = []
    outcomes_lock = threading.Lock()

    def _call(text: str) -> None:
        result = _post_json(base_cap3 + f"/api/session/{sid}/turn", {"text": text})
        with outcomes_lock:
            outcomes.append(result)

    threads = [threading.Thread(target=_call, args=(f"turn-{i}",)) for i in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=30)

    statuses = sorted(s for s, _ in outcomes)
    assert statuses.count(200) == 3
    assert statuses.count(429) == 1
    refused = next(body for status, body in outcomes if status == 429)
    assert refused == {
        "ok": False,
        "error": "session queue full",
        "queue_position": 3,
        "queue_cap": 3,
    }


def test_429_returns_immediately_not_after_lock_wait(
    app: server.App, base_cap3: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = _create(base_cap3, tmp_path / "wsp", "immediate")

    real_turn_sync = app.sessions.dispatcher.turn_sync
    entered: list[str] = []

    def _slow_turn_sync(session_id: str, *args, **kwargs):
        entered.append(session_id)
        time.sleep(1.0)
        return real_turn_sync(session_id, *args, **kwargs)

    monkeypatch.setattr(app.sessions.dispatcher, "turn_sync", _slow_turn_sync)

    def _call(text: str) -> None:
        _post_json(base_cap3 + f"/api/session/{sid}/turn", {"text": text}, timeout=30)

    admitted = [threading.Thread(target=_call, args=(f"a-{i}",)) for i in range(3)]
    for t in admitted:
        t.start()
    deadline = time.monotonic() + 5
    while len(entered) < 3 and time.monotonic() < deadline:
        time.sleep(0.01)
    assert len(entered) == 3

    start = time.monotonic()
    status, body = _post_json(base_cap3 + f"/api/session/{sid}/turn", {"text": "no"}, timeout=5)
    elapsed = time.monotonic() - start
    assert status == 429
    assert body["error"] == "session queue full"
    assert elapsed < 0.3, f"refusal took {elapsed:.3f}s — cap check blocked on the turn lock"

    for t in admitted:
        t.join(timeout=10)


def test_dequeue_frees_a_slot_for_the_next_caller(base_cap3: str, tmp_path: Path) -> None:
    sid = _create(base_cap3, tmp_path / "wsp", "freeing")
    for i in range(4):
        status, body = _post_json(base_cap3 + f"/api/session/{sid}/turn", {"text": f"t{i}"})
        assert status == 200, (status, body)


def test_config_override_reads_turn_queue_cap_from_toml(tmp_path: Path) -> None:
    cfg = tmp_path / "config.toml"
    cfg.write_text("[session]\nturn_queue_cap = 7\n")
    loaded = lifecycle.load_daemon_config(cfg)
    assert loaded["turn_queue_cap"] == 7


def test_config_missing_file_uses_defaults(tmp_path: Path) -> None:
    loaded = lifecycle.load_daemon_config(tmp_path / "does-not-exist.toml")
    assert loaded["turn_queue_cap"] == 4


def test_config_malformed_toml_falls_back_to_defaults(tmp_path: Path) -> None:
    cfg = tmp_path / "config.toml"
    cfg.write_text("[session\nturn_queue_cap = oops\n")
    loaded = lifecycle.load_daemon_config(cfg)
    assert loaded["turn_queue_cap"] == 4
