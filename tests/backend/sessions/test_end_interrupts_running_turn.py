# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""UI sprint 107: ending a session while its turn runs.

Sprint 101 made quit interrupt a running turn before ending its session, because turns have no
time limit and the end turn waits for the session's lock. `POST /api/session/<id>/end` kept the
old order: it queued its end turn behind the running one, so the request returned only when the
model finished, however long that took. It now interrupts first, as quit and ctrl+c do.
"""

from __future__ import annotations

from support.serving import record_tail_seq, serving, wait_model_started

import asyncio
import json
import threading
import time
from pathlib import Path
from urllib.request import Request, urlopen

from substrate import PRODUCER_CANCELLED, read_record  # noqa: E402
from substrate_language_models.deterministic_responder import DeterministicResponder  # noqa: E402
from topologies.session.session_management.session_catalog.manifest import SessionManifest  # noqa: E402
from topologies.session.session_management.session_catalog.manifest import SessionStatus  # noqa: E402
from topologies.session.events import UserMessage  # noqa: E402
from topologies.session.topology import SessionTopology  # noqa: E402
from topologies.session.configuration import SessionConfig  # noqa: E402

import server  # noqa: E402
from support.registry_build import make_registry  # noqa: E402
from substrate import Topology


class _Thinks(DeterministicResponder):
    calls = 0

    async def respond(self, request):
        type(self).calls += 1
        if type(self).calls == 2:
            await asyncio.sleep(60)
        return await super().respond(request)


def test_end_interrupts_a_running_turn(app: server.App, tmp_path: Path) -> None:
    _Thinks.calls = 0
    responder = _Thinks(seed=0)

    def factory(m: SessionManifest, first: UserMessage | None = None) -> Topology:
        return SessionTopology(
            config=SessionConfig(
                driver=responder,
                driver_name="deterministic",
                driver_context_tokens=4096,
                seed="",
                tools={},
                per_turn="",
                max_turns=200,
                turn_max_steps=4,
                session_id=m.session_id,
                workspace_path=m.workspace,
                script=None,
                first_turn_user_message=first,
            )
        )

    reg = make_registry(base=tmp_path, session_topology_factory=factory)
    app.sessions = reg
    with serving(app) as base:
        sid = reg.catalog.create(
            session_id="s_0123456789abcde7",
            name=None,
            driver="deterministic",
            workspace=str(tmp_path / "ws"),
            workspace_shape="flat",
            bundle=None,
            seed="",
        ).session_id

        def turn(text: str, i: int) -> None:
            reg.dispatcher.turn_sync(
                sid,
                UserMessage(text=text, turn_index=i, assembled_prompt=text, slash_source="user"),
            )

        turn("first", 0)

        tail = record_tail_seq(Path(reg.catalog.get(sid).record_root))
        worker = threading.Thread(target=lambda: turn("second", 1), daemon=True)
        worker.start()
        wait_model_started(Path(reg.catalog.get(sid).record_root), after_seq=tail)
        assert reg.catalog.get(sid).status == SessionStatus.RUNNING

        req = Request(
            f"{base}/api/session/{sid}/end",
            data=json.dumps({"source": "user_end"}).encode(),
            method="POST",
            headers={"Content-Type": "application/json"},
        )
        t1 = time.monotonic()
        with urlopen(req, timeout=45) as r:
            body = json.loads(r.read())
        elapsed = time.monotonic() - t1

        assert elapsed < 10, f"/end waited {elapsed:.1f} s behind a running turn"
        assert body["status"] == SessionStatus.ENDED, body
        worker.join(5)
        kinds = [e["kind"] for e in read_record(Path(reg.catalog.get(sid).record_root))]
        assert PRODUCER_CANCELLED in kinds, "the running turn was interrupted, on the record"
        assert "SessionEnded" in kinds


def test_delete_interrupts_a_running_turn(tmp_path: Path) -> None:
    _Thinks.calls = 0
    responder = _Thinks(seed=0)

    def factory(m: SessionManifest, first: UserMessage | None = None) -> Topology:
        return SessionTopology(
            config=SessionConfig(
                driver=responder,
                driver_name="deterministic",
                driver_context_tokens=4096,
                seed="",
                tools={},
                per_turn="",
                max_turns=200,
                turn_max_steps=4,
                session_id=m.session_id,
                workspace_path=m.workspace,
                script=None,
                first_turn_user_message=first,
            )
        )

    reg = make_registry(base=tmp_path, session_topology_factory=factory)
    sid = reg.catalog.create(
        session_id="s_0123456789abcde8",
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed="",
    ).session_id

    def turn(text: str, i: int) -> None:
        reg.dispatcher.turn_sync(
            sid, UserMessage(text=text, turn_index=i, assembled_prompt=text, slash_source="user")
        )

    turn("first", 0)

    tail = record_tail_seq(Path(reg.catalog.get(sid).record_root))
    worker = threading.Thread(target=lambda: turn("second", 1), daemon=True)
    worker.start()
    wait_model_started(Path(reg.catalog.get(sid).record_root), after_seq=tail)
    assert reg.catalog.get(sid).status == SessionStatus.RUNNING
    record_root = Path(reg.catalog.get(sid).record_root)

    t1 = time.monotonic()
    reg.removal.delete(sid)
    assert time.monotonic() - t1 < 10
    assert reg.catalog.get(sid) is None
    worker.join(5)
    assert PRODUCER_CANCELLED in [e["kind"] for e in read_record(record_root)]


def test_settings_change_mid_turn_without_waiting(tmp_path: Path) -> None:
    _Thinks.calls = 0
    responder = _Thinks(seed=0)

    def factory(m: SessionManifest, first: UserMessage | None = None) -> Topology:
        return SessionTopology(
            config=SessionConfig(
                driver=responder,
                driver_name="deterministic",
                driver_context_tokens=4096,
                seed="",
                tools={},
                per_turn="",
                max_turns=200,
                turn_max_steps=4,
                session_id=m.session_id,
                workspace_path=m.workspace,
                script=None,
                first_turn_user_message=first,
            )
        )

    reg = make_registry(base=tmp_path, session_topology_factory=factory)
    sid = reg.catalog.create(
        session_id="s_0123456789abcde9",
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed="",
    ).session_id

    def turn(text: str, i: int) -> None:
        reg.dispatcher.turn_sync(
            sid, UserMessage(text=text, turn_index=i, assembled_prompt=text, slash_source="user")
        )

    turn("first", 0)

    tail = record_tail_seq(Path(reg.catalog.get(sid).record_root))
    worker = threading.Thread(target=lambda: turn("second", 1), daemon=True)
    worker.start()
    wait_model_started(Path(reg.catalog.get(sid).record_root), after_seq=tail)

    t1 = time.monotonic()
    reg.catalog.set_name(sid, "renamed-mid-turn")
    reg.manifest_edits.set_driver(sid, "some-other-driver")
    reg.manifest_edits.set_per_turn(sid, "prefix")
    assert time.monotonic() - t1 < 2
    after = reg.catalog.get(sid)
    assert (after.name, after.driver, after.per_turn) == (
        "renamed-mid-turn",
        "some-other-driver",
        "prefix",
    )
    assert after.status == SessionStatus.RUNNING, "the change did not stop the turn"
    assert reg.names.by_name("renamed-mid-turn") == sid
    reg.interrupter.interrupt(sid, tier="hard")
    worker.join(10)
    assert not worker.is_alive()
    on_disk = json.loads((tmp_path / sid / "manifest.json").read_text())
    assert on_disk["name"] == "renamed-mid-turn" and on_disk["status"] != SessionStatus.RUNNING
