# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 217d — POST /api/session/<id>/interrupt over the v0.3 cancel primitive.

The endpoint dispatches `Runtime.cancel_producer(instance, cause="external",
caller="daemon:interrupt-hard")` synchronously (up to a 1-second wait for the
loop-side closure) and polls the record for the resulting `ProducerCancelled`
envelope. Response body distinguishes dispatch from landing:

  {"interrupted": true, "landed": true,  "producer": ref, "session_id": ...}
  {"interrupted": true, "landed": false, "producer": ref, "session_id": ...}
  {"interrupted": false, "landed": false, "session_id": ...}

Tests poll the record for the model producer's start envelope before firing the
interrupt — no wall-clock `time.sleep` to smooth a race.

"""

from __future__ import annotations

import asyncio
import threading
import time
from collections.abc import AsyncIterator
from enum import StrEnum
from pathlib import Path

import pytest
from support.serving import call, serving  # noqa: E402
from msgspec import Struct
from substrate import read_record  # noqa: E402
from substrate import PRODUCER_CANCELLED, PRODUCER_STARTED  # noqa: E402
from substrate import PerEvent, any_of, pause_await_input, quiescence  # noqa: E402
from substrate import Initial, Producer, ProducerCancelled, Topology, Trigger  # noqa: E402
from topologies.session.events import UserMessage  # noqa: E402

import server  # noqa: E402
from support.registry_build import make_registry  # noqa: E402
from topologies.session.events import Park
from topologies.session.session_inputs.input_producer import SESSION_INPUT
from topologies.session.session_inputs.interrupt import PENDING_INTERRUPT


class SlowReply(Struct, frozen=True):
    text: str


def _interruptible_topology() -> object:
    async def _slow_model(_inp: object) -> AsyncIterator[SlowReply]:
        await asyncio.sleep(5.0)
        yield SlowReply(text="should-not-reach")

    async def _park(inp: object) -> AsyncIterator[Park]:
        reason = inp.get("reason", "unknown") if hasattr(inp, "get") else "unknown"
        yield Park(awaiting="UserMessage", turn_index=0, reason=reason)

    class Kind(StrEnum):
        MODEL = "model"
        PARK = "park"
        PARK_ON_INTERRUPT = "park-on-interrupt"
        RESUME_ON_USER = "resume-on-user"

    model = Producer(_slow_model, (SlowReply,), deterministic=True, name=Kind.MODEL)
    park = Producer(_park, (Park,), deterministic=True, name=Kind.PARK)
    return Topology(
        producers=(model, park, SESSION_INPUT),
        triggers=(
            Trigger(
                on=ProducerCancelled,
                start=park,
                input=lambda ctx: {"reason": "interrupt"},
                policy=PerEvent(),
                name=Kind.PARK_ON_INTERRUPT,
            ),
            Trigger(
                on=UserMessage,
                start=model,
                input=lambda ctx: {},
                policy=PerEvent(),
                name=Kind.RESUME_ON_USER,
            ),
        ),
        initial=(Initial(model, {}),),
        termination=any_of(
            pause_await_input(
                when=lambda tctx: tctx.event is not None and tctx.event.kind == "Park",
                resume_condition="UserMessage",
            ),
            quiescence(),
        ),
    )


def _test_factory(manifest: object, first_turn_user_message: object = None) -> object:
    del first_turn_user_message
    return _interruptible_topology()


@pytest.fixture
def base(app: server.App, tmp_path: Path) -> str:
    app.sessions = make_registry(
        base=tmp_path,
        session_topology_factory=_test_factory,
    )
    with serving(app) as base:
        yield base


def _post_json(url: str, body: dict | None, timeout: float = 30) -> tuple[int, dict]:
    status, payload = call("POST", url, body, timeout=timeout)
    return status, payload


def _create(base: str, workspace: Path) -> str:
    _s, body = _post_json(
        base + "/api/session",
        {"driver": "deterministic", "workspace": str(workspace)},
    )
    return body["session_id"]


def _wait_for_model_started(record_root: Path, timeout: float = 5.0) -> None:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            for env in read_record(record_root):
                if env.get("kind") != PRODUCER_STARTED:
                    continue
                producer = (env.get("payload") or {}).get("producer") or {}
                if isinstance(producer, dict) and producer.get("kind") == "model":
                    return
        except Exception:  # noqa: BLE001 — mid-write; poll again
            pass
        time.sleep(0.05)
    raise AssertionError("model producer never started within timeout")


@pytest.mark.timeout(20)
def test_interrupt_parks_the_session_with_producer_cancelled_and_provenance(
    base: str, tmp_path: Path
) -> None:
    sid = _create(base, tmp_path / "wsp")

    turn_result: dict[str, object] = {}

    def fire_turn() -> None:
        status, body = _post_json(base + f"/api/session/{sid}/turn", {"text": "hello"}, timeout=15)
        turn_result["status"] = status
        turn_result["body"] = body

    t = threading.Thread(target=fire_turn)
    t.start()

    record_root = tmp_path / sid / "record"
    _wait_for_model_started(record_root, timeout=5.0)

    int_status, int_body = _post_json(base + f"/api/session/{sid}/interrupt", None)
    assert int_status == 200
    assert int_body["interrupted"] is True
    assert int_body["landed"] is True
    assert int_body["producer"]["kind"] == "model"
    assert int_body["producer"]["instance"]

    t.join(timeout=15)
    assert not t.is_alive(), "turn thread did not finish"

    body = turn_result["body"]
    assert body["status"] == "parked"

    envs = list(read_record(record_root))

    cancelled = [e for e in envs if e["kind"] == PRODUCER_CANCELLED]
    assert len(cancelled) == 1
    payload = cancelled[0]["payload"]
    assert payload["producer"]["kind"] == "model"
    assert payload["cause"] == "external"
    assert payload["caller"] == "daemon:interrupt-hard"

    park_events = [e for e in envs if e["kind"] == "Park"]
    assert len(park_events) >= 1
    assert park_events[0]["payload"]["reason"] == "interrupt"


@pytest.mark.timeout(10)
def test_interrupt_on_idle_session_returns_false(base: str, tmp_path: Path) -> None:
    sid = _create(base, tmp_path / "wsp")
    status, body = _post_json(base + f"/api/session/{sid}/interrupt", None)
    assert status == 200
    assert body["interrupted"] is False
    assert body["landed"] is False


@pytest.mark.timeout(10)
def test_interrupt_on_unknown_session_returns_404(base: str) -> None:
    status, body = _post_json(base + "/api/session/s_nonexistent/interrupt", None)
    assert status == 404


@pytest.mark.timeout(20)
def test_interrupt_with_max_wait_ms_zero_returns_landed_false(base: str, tmp_path: Path) -> None:
    sid = _create(base, tmp_path / "wsp")

    def fire_turn() -> None:
        _post_json(base + f"/api/session/{sid}/turn", {"text": "hello"}, timeout=15)

    t = threading.Thread(target=fire_turn)
    t.start()

    record_root = tmp_path / sid / "record"
    _wait_for_model_started(record_root, timeout=5.0)

    int_status, int_body = _post_json(base + f"/api/session/{sid}/interrupt?max_wait_ms=0", None)
    assert int_status == 200
    assert int_body["interrupted"] is True
    assert int_body["landed"] is False
    assert int_body["producer"]["kind"] == "model"

    t.join(timeout=15)


@pytest.mark.timeout(10)
def test_interrupt_malformed_max_wait_ms_returns_400(base: str, tmp_path: Path) -> None:
    sid = _create(base, tmp_path / "wsp")
    status, body = _post_json(base + f"/api/session/{sid}/interrupt?max_wait_ms=abc", None)
    assert status == 400
    assert "max_wait_ms" in body["error"]


@pytest.mark.timeout(10)
def test_a_pending_interrupt_says_so(
    app: server.App, base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sid = _create(base, tmp_path / "wsp")
    monkeypatch.setattr(
        app.sessions.interrupter, "interrupt", lambda *_a, **_k: dict(PENDING_INTERRUPT)
    )
    status, body = _post_json(base + f"/api/session/{sid}/interrupt?max_wait_ms=200", None)
    assert status == 200
    assert body["interrupted"] is True and body["pending"] is True and body["landed"] is False


@pytest.mark.parametrize(
    ("query", "refusal"),
    [
        ("max_wait_ms=soon", "max_wait_ms must be an integer, got 'soon'"),
        ("max_wait_ms=soon&tier=loud", "max_wait_ms must be an integer, got 'soon'"),
        ("tier=loud", "tier must be 'soft' or 'hard', got 'loud'"),
    ],
)
def test_an_interrupt_names_what_it_cannot_read(
    base: str, tmp_path: Path, query: str, refusal: str
) -> None:
    asked = {"driver": "deterministic", "workspace": str(tmp_path / "workspace")}
    created = call("POST", base + "/api/session", asked)[1]
    interrupt = f"{base}/api/session/{created['session_id']}/interrupt?{query}"
    assert call("POST", interrupt) == (400, {"error": refusal})
