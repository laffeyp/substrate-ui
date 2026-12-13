# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 225a — POST /api/topology/<name>/run one-shot dispatch tests.

Four cases per the card's assertions block:
  1. Deterministic best_of_n_verified round-trip: 200 + terminal envelope.
  2. Unknown application name → 404.
  3. Session-shape manifest (daily) → 400 pointing at POST /api/session.
  4. Missing required input → 400 naming the field.
"""

from __future__ import annotations

import asyncio
import json
import threading
import time
from enum import StrEnum
from pathlib import Path
from typing import Any

import pytest
from _serving import call, serving  # noqa: E402
from msgspec import Struct
from substrate_boundary import (  # noqa: E402
    Initial,
    PerEvent,
    Producer,
    Topology,
    Trigger,
    api,
    quiescence,
)
from orchestration.applications import one_shot_runs  # noqa: E402
from orchestration.applications.catalog import load_manifests  # noqa: E402

import server  # noqa: E402
from orchestration import state_folders  # noqa: E402


class HeldFirst(Struct, frozen=True):
    value: int


class HeldSecond(Struct, frozen=True):
    value: int


class HeldVocabulary(StrEnum):
    AFTER_FIRST = "after-first"


@pytest.fixture
def base(app: server.App, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> str:
    _sb = tmp_path / "sessions"
    monkeypatch.setattr(state_folders, "sessions_base", lambda: _sb)
    state_folders.sessions_base().mkdir(parents=True)
    app.install_registry(base=state_folders.sessions_base())
    app.applications = load_manifests()
    with serving(app) as base:
        yield base


def _post(url: str, body: dict) -> tuple[int, dict]:
    status, payload = call("POST", url, body, timeout=60)
    return status, payload


def test_best_of_n_verified_dispatch_writes_a_finalised_record(base: str) -> None:
    status, body = _post(
        base + "/api/topology/best_of_n_verified/run",
        {
            "inputs": {
                "task": "double 3",
                "drafter_model": "deterministic",
                "verify_model": "deterministic",
                "n": 2,
                "max_rounds": 1,
            }
        },
    )
    assert status == 200, body
    assert body["status"] == "finalised"
    assert body["application"] == "best_of_n_verified"
    record_root = Path(body["record_root"])
    envelopes = list(api.read_record(record_root))
    assert envelopes, "record has no envelopes after finalise"
    assert envelopes[0]["kind"] == api.RUN_STARTED
    assert any(env["kind"] == api.RUN_FINALISED for env in envelopes)


def test_unknown_application_returns_404(base: str) -> None:
    status, body = _post(base + "/api/topology/no-such-app/run", {"inputs": {}})
    assert status == 404
    assert "no-such-app" in json.dumps(body)


def test_session_shape_manifest_returns_400_pointing_at_post_session(base: str) -> None:
    status, body = _post(base + "/api/topology/daily/run", {"inputs": {}})
    assert status == 400
    assert "session" in json.dumps(body).lower()
    assert "POST /api/session" in json.dumps(body)


def test_missing_required_input_returns_400_naming_the_field(base: str) -> None:
    status, body = _post(
        base + "/api/topology/best_of_n_verified/run",
        {
            "inputs": {
                "drafter_model": "deterministic",
                "verify_model": "deterministic",
            }
        },
    )
    assert status == 400
    assert "task" in json.dumps(body)


def _held_topology(gate: threading.Event) -> Topology:
    async def first(_input: Any) -> Any:
        yield HeldFirst(value=1)

    async def second(_input: Any) -> Any:
        await asyncio.to_thread(gate.wait, 30)
        yield HeldSecond(value=2)

    first_producer: Producer[Any, Any] = Producer(first, (HeldFirst,))
    second_producer: Producer[Any, Any] = Producer(second, (HeldSecond,))
    return Topology(
        producers=(first_producer, second_producer),
        triggers=(
            Trigger(
                on=HeldFirst,
                start=second_producer,
                when=lambda context: True,
                input=lambda context: {},
                name=HeldVocabulary.AFTER_FIRST,
                policy=PerEvent(),
            ),
        ),
        initial=(Initial(first_producer, None),),
        termination=quiescence(),
    )


def _record_kinds(record_root: Path) -> list[str]:
    return [str(envelope["kind"]) for envelope in api.read_record(record_root)]


def test_clear_during_an_awaited_run_keeps_the_record_being_written(
    app: server.App, base: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    gate = threading.Event()
    monkeypatch.setitem(
        one_shot_runs.APP_BUILDERS,
        "best_of_n_verified",
        lambda responders, inputs, folder: _held_topology(gate),
    )
    earlier = set(state_folders.runs_dir().glob("s_topo_*.record"))
    answers: list[tuple[int, dict]] = []
    caller = threading.Thread(
        target=lambda: answers.append(
            _post(
                base + "/api/topology/best_of_n_verified/run",
                {
                    "inputs": {
                        "task": "held",
                        "drafter_model": "deterministic",
                        "verify_model": "deterministic",
                    },
                    "await_completion": True,
                },
            )
        )
    )
    caller.start()
    try:
        deadline = time.time() + 20
        records: list[Path] = []
        while time.time() < deadline:
            records = sorted(set(state_folders.runs_dir().glob("s_topo_*.record")) - earlier)
            if records and any("HeldFirst" in kind for kind in _record_kinds(records[0])):
                break
            time.sleep(0.05)
        assert records, (answers, earlier, list(state_folders.runs_dir().iterdir()))
        before = _record_kinds(records[0])
        call("POST", base + "/api/runs/clear", None)
        assert records[0].exists()
        assert _record_kinds(records[0]) == before
        held_status, _ = call(
            "GET",
            base + f"/api/topology/best_of_n_verified/status?run_id={records[0].stem}",
        )
        assert held_status == 404
    finally:
        gate.set()
        caller.join(timeout=30)
    assert answers and answers[0][0] == 200, answers
    assert answers[0][1]["status"] == "finalised"
    assert api.RUN_FINALISED in _record_kinds(Path(answers[0][1]["record_root"]))
    done_status, _ = call(
        "GET",
        base + f"/api/topology/best_of_n_verified/status?run_id={answers[0][1]['run_id']}",
    )
    assert done_status == 404
    assert answers[0][1]["run_id"] not in app.one_shot_runs.live_run_ids()
