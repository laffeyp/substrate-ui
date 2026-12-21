# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What `delegate` tells its caller when a turn runs out of time, gives no answer or finds its
session gone, whose time limit holds, and what stops a call before any child starts."""

from __future__ import annotations

import asyncio
import threading
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any

import pytest

from substrate import read_record
from substrate_language_models.model_call import ModelRequest, ModelResponse, ModelUsage
from substrate_testing.tool_arguments import cancel_ctx, run_decoded
from support.registry_build import build_registry, delegate_owners, run_turn
from topologies.session.child_session_delegation.delegate_tool import make_delegate
from topologies.session.events import UserMessage
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.sessions import Sessions
from topologies.session.turn_execution.exceptions import SessionEndedMidTurnError


class _Model:
    def __init__(self, on_asked: Callable[[], None] = lambda: None) -> None:
        self._on_asked = on_asked

    async def respond(self, request: ModelRequest) -> ModelResponse:
        self._on_asked()
        task = request.prompt.rpartition("USER: ")[2]
        if task.startswith("wait"):
            await asyncio.Event().wait()
        if task.startswith("fail"):
            raise RuntimeError("the model is gone")
        return ModelResponse(text="done", usage=ModelUsage("scripted", 1, 1, 0))


def _open(
    sessions: Sessions, tmp_path: Path, session_id: str, name: str | None = None
) -> SessionManifest:
    return sessions.catalog.create(
        session_id=session_id,
        name=name,
        driver="scripted",
        workspace=str(tmp_path / "workspace"),
        workspace_shape="flat",
        bundle=None,
        seed="",
        make_repository=False,
    )


def _delegate(sessions: Sessions, asked: dict[str, Any], **settings: float) -> dict[str, Any]:
    tool = make_delegate(**delegate_owners(sessions), parent_session_id="s_parent", **settings)
    told: dict[str, Any] = run_decoded(tool, [asked])
    return told


def test_a_caller_that_is_not_registered_is_refused(tmp_path: Path) -> None:
    sessions = build_registry(tmp_path, _Model())

    with pytest.raises(ValueError, match="the calling session 's_parent' is not registered"):
        _delegate(sessions, {"task": "answer"})


@pytest.mark.parametrize(
    ("of_the_call", "of_the_tool"),
    [({"timeout_seconds": 0.5}, {}), ({}, {"timeout_seconds": 0.5})],
)
def test_a_child_past_its_time_is_the_tools_failure(
    tmp_path: Path, of_the_call: dict[str, float], of_the_tool: dict[str, float]
) -> None:
    sessions = build_registry(tmp_path, _Model())
    _open(sessions, tmp_path, "s_parent")

    with pytest.raises(
        ValueError, match=r"^delegate: the child session s_\w+: turn_failed: .* exceeded 0\.5s"
    ):
        _delegate(sessions, {"task": "wait", **of_the_call}, **of_the_tool)


def test_the_calls_own_time_limit_comes_before_the_tools(tmp_path: Path) -> None:
    sessions = build_registry(tmp_path, _Model())
    _open(sessions, tmp_path, "s_parent")

    with pytest.raises(ValueError, match=r"exceeded 0\.5s"):
        _delegate(sessions, {"task": "wait", "timeout_seconds": 0.5}, timeout_seconds=20.0)


def test_one_child_of_several_that_fails_is_told_apart(tmp_path: Path) -> None:
    sessions = build_registry(tmp_path, _Model())
    _open(sessions, tmp_path, "s_parent")

    told = _delegate(
        sessions, {"children": [{"task": "answer"}, {"task": "fail", "name": "second"}]}
    )

    assert told["ok"] is True
    assert told["answers"] == {"c0": "done"}
    assert told["failed"] == {"second": {"error": "no_final_answer", "failure_class": "no_answer"}}
    assert list(told["session_ids"]) == list(told["child_roots"]) == ["c0", "second"]
    assert told["via"] == "fanout:2"


def test_several_children_past_the_cap_start_none(tmp_path: Path) -> None:
    sessions = build_registry(tmp_path, _Model())
    parent = _open(sessions, tmp_path, "s_parent")

    with pytest.raises(
        ValueError,
        match=r"^delegate: 2 more children would exceed max_children=1 \(already started 0\)$",
    ):
        _delegate(sessions, {"children": [{"task": "one"}, {"task": "two"}]}, max_children=1)

    assert [manifest.session_id for manifest in sessions.catalog.list_all()] == [parent.session_id]


def test_a_standing_session_that_goes_while_its_turn_waits_is_named_in_the_refusal(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    sessions = build_registry(tmp_path, _Model())
    _open(sessions, tmp_path, "s_reviewer", "reviewer")
    was_found = threading.Event()
    get = sessions.catalog.get

    def get_and_tell(session_id: str) -> SessionManifest | None:
        manifest = get(session_id)
        was_found.set()
        return manifest

    monkeypatch.setattr(sessions.catalog, "get", get_and_tell)
    with ThreadPoolExecutor() as pool:
        with sessions.turn_queue.lock_for("s_reviewer"):
            told = pool.submit(
                _delegate, sessions, {"task": "answer", "child_session_name": "reviewer"}
            )
            assert was_found.wait(10)
            sessions.catalog.remove("s_reviewer")
        refusal = told.exception(timeout=10)

    assert isinstance(refusal, ValueError)
    assert str(refusal) == (
        "delegate: session_ended_mid_delegate ('reviewer'): "
        "session 's_reviewer' vanished before the turn started"
    )
    assert isinstance(refusal.__cause__, SessionEndedMidTurnError)


def test_a_standing_session_whose_model_fails_gives_no_answer(tmp_path: Path) -> None:
    hooks: list[Callable[[], None]] = []
    hooks_when_asked: list[int] = []
    model = _Model(lambda: hooks_when_asked.append(len(hooks)))
    sessions = build_registry(tmp_path, model)
    reviewer = _open(sessions, tmp_path, "s_reviewer", "reviewer")
    run_turn(sessions, "s_reviewer", "answer")
    last_seq = max(event["seq"] for event in read_record(reviewer.record_root))
    tool = make_delegate(**delegate_owners(sessions), parent_session_id="s_parent")

    with pytest.raises(
        ValueError,
        match=r"^delegate: standing session 'reviewer' produced no FinalAnswer for this turn "
        rf"\(tail seq at turn start: {last_seq}\)$",
    ):
        run_decoded(tool, [{"task": "fail", "child_session_name": "reviewer"}], cancel_ctx(hooks))

    assert hooks_when_asked == [0, 1]
    messages = [
        (event["payload"]["text"], event["payload"]["turn_index"])
        for event in read_record(reviewer.record_root)
        if event["kind"] == UserMessage.__name__
    ]
    assert messages == [("answer", 0), ("fail", 1)]
