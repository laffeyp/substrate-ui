# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey

from __future__ import annotations

import asyncio
import threading
import time
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

from substrate import Decision, RecordNotAtRestError, read_record
from substrate_language_models.deterministic_responder import DeterministicResponder
from topologies.session.events import FileWritten
from topologies.session.events import SessionEndRequested
from topologies.session.events import UserMessage
from topologies.session.topology_definition import session_topology
from topologies.session.session_management.session_catalog.record_status import scan_record_status
from topologies.session.session_management.sessions import Sessions
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from substrate.testing_support.responders import arespond_respond_to
from support.session_build import session_config
from support.registry_build import make_registry


class _HoldsOnCue(DeterministicResponder):
    respond = arespond_respond_to

    def __init__(self) -> None:
        super().__init__(seed=0)
        self.entered = threading.Event()
        self.release = threading.Event()

    async def arespond(self, prompt: str) -> str:
        if "HOLD" in prompt and not self.release.is_set():
            self.entered.set()
            await asyncio.to_thread(self.release.wait, 30)
        return self._canned(prompt)


def _registry(tmp_path: Path, responder: DeterministicResponder) -> Sessions:
    def factory(manifest: SessionManifest, first_turn_user_message: Any = None) -> Any:
        return session_topology(
            config=session_config(
                driver=responder,
                seed=manifest.seed,
                tools={},
                turn_max_steps=4,
                session_id=manifest.session_id,
                workspace_path=manifest.workspace,
                first_turn_user_message=first_turn_user_message,
            )
        )

    return make_registry(base=tmp_path / "sessions", session_topology_factory=factory)


def _create(reg: Sessions, tmp_path: Path) -> str:
    return reg.catalog.create(
        session_id="s_0123456789abcdef",
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed="",
    ).session_id


def _turn(reg: Sessions, session_id: str, text: str) -> Any:
    def build(_m: SessionManifest, _root: Path) -> UserMessage:
        return UserMessage(
            text=text,
            turn_index=reg.turn_queue.next_turn_index(session_id),
            assembled_prompt=text,
            slash_source="user",
        )

    return reg.dispatcher.turn_sync(session_id, resume_event_builder=build)


_EDIT = FileWritten(path="a.py", old_text="x = 1\n", new_text="x = 2\n", view="editor")


def test_between_turns_the_edit_is_appended_and_the_session_stays_parked(tmp_path: Path) -> None:
    reg = _registry(tmp_path, DeterministicResponder(seed=0))
    session_id = _create(reg, tmp_path)
    fresh = reg.catalog.get(session_id)
    with pytest.raises(RecordNotAtRestError):
        reg.appender.append_event(session_id, _EDIT)
    assert reg.catalog.get(session_id) == fresh

    _, root = _turn(reg, session_id, "first")
    out = reg.appender.append_event(session_id, _EDIT)
    assert out["written"] == "at_rest"
    envs = list(read_record(root))
    assert envs[out["seq"]]["kind"] == "FileWritten"
    assert envs[out["seq"]]["payload"] == {
        "path": "a.py",
        "old_text": "x = 1\n",
        "new_text": "x = 2\n",
        "view": "editor",
    }
    assert scan_record_status(root) == SessionStatus.PARKED

    m2, _ = _turn(reg, session_id, "second")
    assert m2.status == SessionStatus.PARKED
    indexes = [e["payload"]["turn_index"] for e in read_record(root) if e["kind"] == "UserMessage"]
    assert indexes == [0, 1]


def test_an_edit_on_an_ended_session_reaches_the_record_as_the_next_run(tmp_path: Path) -> None:
    reg = _registry(tmp_path, DeterministicResponder(seed=0))
    session_id = _create(reg, tmp_path)
    _turn(reg, session_id, "first")
    ended, root = reg.dispatcher.turn_sync(
        session_id, resume_event=SessionEndRequested(session_id=session_id, source="test")
    )
    assert ended.status == SessionStatus.ENDED
    before = list(read_record(root))
    original_bytes = {path: path.read_bytes() for path in root.glob("events-*.jsonl")}
    assert original_bytes
    assert before[-1]["kind"] == "substrate.RunFinalised"
    previous_run = next(e for e in reversed(before) if e["kind"] == "substrate.RunStarted")

    out = reg.appender.append_event(session_id, _EDIT)

    after = list(read_record(root))
    assert after[: len(before)] == before
    for path, data in original_bytes.items():
        assert path.read_bytes().startswith(data)
    added = after[len(before) :]
    assert [e["kind"] for e in added] == [
        "substrate.RunStarted",
        "FileWritten",
        "substrate.TerminationMatched",
    ]
    assert added[0]["payload"]["previous_run_id"] == previous_run["payload"]["run_id"]
    assert added[0]["payload"]["run_id"] != previous_run["payload"]["run_id"]
    assert out == {"written": "at_rest", "seq": added[1]["seq"]}
    assert added[1]["payload"] == {
        "path": "a.py",
        "old_text": "x = 1\n",
        "new_text": "x = 2\n",
        "view": "editor",
    }
    assert added[2]["payload"]["decision"] == Decision.PAUSE_AWAIT_INPUT.value
    assert scan_record_status(root) == SessionStatus.PARKED
    assert reg.catalog.get(session_id).status == SessionStatus.PARKED
    reg.catalog.boot_scan()
    assert reg.catalog.get(session_id).status == SessionStatus.PARKED

    resumed, resumed_root = _turn(reg, session_id, "second")
    assert resumed_root == root
    assert resumed.status == SessionStatus.PARKED
    continued = list(read_record(root))
    assert continued[: len(after)] == after
    assert sum(e["kind"] == "FileWritten" for e in continued) == 1
    assert sum(e["kind"] == "substrate.RunStarted" for e in continued) == sum(
        e["kind"] == "substrate.RunStarted" for e in after
    )
    assert [e["payload"]["turn_index"] for e in continued if e["kind"] == "UserMessage"] == [0, 1]


def test_during_a_turn_the_edit_goes_through_the_live_run(tmp_path: Path) -> None:
    responder = _HoldsOnCue()
    reg = _registry(tmp_path, responder)
    session_id = _create(reg, tmp_path)
    _turn(reg, session_id, "first")

    done: dict[str, Any] = {}
    worker = threading.Thread(target=lambda: done.update(r=_turn(reg, session_id, "HOLD second")))
    worker.start()
    try:
        assert responder.entered.wait(30), "the second turn's model step started"
        out = reg.appender.append_event(session_id, _EDIT)
    finally:
        responder.release.set()
        worker.join(60)
    assert out == {"written": "live", "seq": None}
    m2, root = done["r"]
    assert m2.status == SessionStatus.PARKED
    envs = list(read_record(root))
    kinds = [e["kind"] for e in envs]
    second = [i for i, e in enumerate(envs) if e["kind"] == "UserMessage"][1]
    edit = kinds.index("FileWritten")
    returned = [i for i, k in enumerate(kinds) if k == "Returned"][1]
    assert second < edit < returned, "the edit is inside the second turn"
    assert envs[edit]["producer"] is None


class _RecordingRuntime:
    def __init__(self) -> None:
        self.events: list[Any] = []

    def is_running(self) -> bool:
        return True

    def inject_event(self, event: Any) -> None:
        self.events.append(event)


def _busy_run(reg: Sessions, session_id: str, loop: asyncio.AbstractEventLoop) -> _RecordingRuntime:
    runtime = _RecordingRuntime()
    reg.running_turns.get = lambda _session_id: SimpleNamespace(runtime=runtime, loop=loop)  # type: ignore[method-assign,assignment,return-value]
    assert reg.turn_queue.lock_for(session_id).acquire(blocking=False)
    return runtime


def test_an_edit_made_while_the_loop_is_busy_is_written_once(tmp_path: Path) -> None:
    reg = _registry(tmp_path, DeterministicResponder(seed=0))
    session_id = _create(reg, tmp_path)
    loop = asyncio.new_event_loop()
    faults: list[dict[str, Any]] = []
    loop.set_exception_handler(lambda _loop, context: faults.append(context))
    runtime = _busy_run(reg, session_id, loop)
    loop.call_soon(time.sleep, 2.4)
    worker = threading.Thread(target=loop.run_forever)
    worker.start()
    try:
        out = reg.appender.append_event(session_id, _EDIT)
        asyncio.run_coroutine_threadsafe(asyncio.sleep(0.1), loop).result(10)
    finally:
        loop.call_soon_threadsafe(loop.stop)
        worker.join(10)
        loop.close()
    assert out == {"written": "live", "seq": None}
    assert runtime.events == [_EDIT]
    assert faults == []


def test_an_edit_the_caller_gave_up_on_is_never_written(tmp_path: Path) -> None:
    reg = _registry(tmp_path, DeterministicResponder(seed=0))
    session_id = _create(reg, tmp_path)
    loop = asyncio.new_event_loop()
    runtime = _busy_run(reg, session_id, loop)
    try:
        with pytest.raises(TimeoutError):
            reg.appender.append_event(session_id, _EDIT, timeout_seconds=0.3)
        loop.run_until_complete(asyncio.sleep(0.05))
    finally:
        loop.close()
    assert runtime.events == []
