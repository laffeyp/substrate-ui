# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The delegate, run_topology and run_topology_poll tools driven by a live model against a stub
daemon client."""

from __future__ import annotations

from pathlib import Path

import pytest

from backend.applications.one_shot_runs import RunReport
from stub_runs import Started, StubRuns
from topologies.session.session_tools.run_topology import make_run_topology
from topologies.session.session_tools.run_topology import make_run_topology_poll
from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate_language_models.ollama.responder import OllamaResponder
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from topologies.session.child_session_delegation.delegate_tool import make_delegate
from support.session_build import session_config
from support.registry_build import delegate_owners
from support.registry_build import make_registry
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from support.record_frames import frames_of_kind
from support.record_frames import read_frames
from support.session_turns import last_reply
from support.live_models import require_models
from substrate import Topology

pytestmark = [pytest.mark.realmodel, pytest.mark.usefixtures("no_escape_guard")]

_DRIVER = "qwen2.5:7b-instruct"


def _open(*, tmp_path: Path, tools: dict, first_text: str) -> tuple[Path, Topology]:
    workspace = tmp_path / "workspace"
    workspace.mkdir(parents=True, exist_ok=True)
    return workspace, SessionTopology(
        config=session_config(
            seed="",
            driver=OllamaResponder(
                _DRIVER,
                max_tokens=220,
                temperature=0,
                system="You have access to tools. Call the RIGHT one. Do EXACTLY what the user asks.",
            ),
            driver_name=_DRIVER,
            driver_context_tokens=8192,
            tools=tools,
            max_turns=6,
            turn_max_steps=4,
            session_id="s_spawn_test",
            workspace_path=str(workspace),
            first_turn_user_message=UserMessage(
                text=first_text, turn_index=0, assembled_prompt=first_text, slash_source="test"
            ),
        )
    )


@pytest.mark.asyncio
@pytest.mark.timeout(90)
async def test_delegate_child_returns_and_parent_quotes_it(tmp_path: Path) -> None:
    require_models(_DRIVER)
    workspace = tmp_path / "workspace"
    workspace.mkdir()

    def _child(m: SessionManifest, first: UserMessage | None = None) -> Topology:
        return SessionTopology(
            config=session_config(
                seed="",
                driver=DeterministicResponder(seed=0),
                driver_name=m.driver,
                driver_context_tokens=4096,
                tools={},
                session_id=m.session_id,
                workspace_path=m.workspace,
                first_turn_user_message=first,
            )
        )

    registry = make_registry(base=tmp_path / "sessions", session_topology_factory=_child)
    registry.catalog.create(
        session_id="s_spawn_test",
        name=None,
        driver="deterministic",
        workspace=str(workspace),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )
    delegate = make_delegate(
        **delegate_owners(registry),
        parent_session_id="s_spawn_test",
        max_depth=1,
        max_children=2,
        timeout_seconds=60.0,
    )
    tools = {"delegate": delegate}
    _ws, factory = _open(
        tmp_path=tmp_path,
        tools=tools,
        first_text=(
            "Call delegate once with task='add 2 and 3 using the calculator'. "
            "Then reply with the child_root path the tool returned, in one short sentence."
        ),
    )
    result = await factory.run(tmp_path / "record", persistent=True)
    assert result.status == "paused"
    envs = read_frames(tmp_path / "record")
    assert any(c["payload"].get("tool") == "delegate" for c in frames_of_kind(envs, "ToolCall"))
    tr = frames_of_kind(envs, "ToolResult")
    ok = [r for r in tr if r["payload"].get("ok") is True]
    assert ok, f"no successful delegate: {[r['payload'] for r in tr]}"
    output = ok[0]["payload"].get("output") or {}
    assert "answer" in output and "child_root" in output and "session_id" in output, (
        f"delegate ToolResult must carry (answer, child_root, session_id); got {output}"
    )
    child_root = str(output["child_root"])
    assert child_root.startswith(str(tmp_path)), (
        f"child_root {child_root!r} escaped tmp_path {tmp_path!r}"
    )
    answer = last_reply(envs)
    fragment = Path(child_root).name
    assert fragment in answer or "child" in answer.lower(), (
        f"parent must quote the child_root; got answer={answer!r}, child_root={child_root!r}"
    )


@pytest.mark.asyncio
@pytest.mark.timeout(60)
async def test_run_topology_dispatches_via_stub_runs(tmp_path: Path) -> None:
    require_models(_DRIVER)
    record_root = tmp_path / "records" / "code_review-run_1234.record"
    stub = StubRuns(started=Started("run_1234", record_root, "running"))
    tools = {"run_topology": make_run_topology(stub)}
    _ws, factory = _open(
        tmp_path=tmp_path,
        tools=tools,
        first_text=(
            "Call run_topology with name='code_review' and inputs={'pr': 1}. "
            "Then tell me the run_id it returned."
        ),
    )
    result = await factory.run(tmp_path / "record", persistent=True)
    assert result.status == "paused"
    envs = read_frames(tmp_path / "record")
    assert any(c["payload"].get("tool") == "run_topology" for c in frames_of_kind(envs, "ToolCall"))
    tr = frames_of_kind(envs, "ToolResult")
    ok = [r for r in tr if r["payload"].get("ok") is True]
    assert ok, f"no successful run_topology: {[r['payload'] for r in tr]}"
    assert stub.calls, "the stub runs owner was not called"
    _kind, (name, inputs, *_settings) = stub.calls[-1]
    assert name == "code_review", stub.calls
    assert isinstance(inputs, dict) and inputs.get("pr") == 1, stub.calls
    assert "run_1234" in last_reply(envs), last_reply(envs)


@pytest.mark.asyncio
@pytest.mark.timeout(60)
async def test_run_topology_poll_reads_status_via_stub(tmp_path: Path) -> None:
    require_models(_DRIVER)
    record_root = tmp_path / "records" / "run_1234.record"
    stub = StubRuns(report=RunReport("run_abcd", "finalised", record_root, 0.0, {"answer": "42"}))
    tools = {"run_topology_poll": make_run_topology_poll(stub)}
    _ws, factory = _open(
        tmp_path=tmp_path,
        tools=tools,
        first_text=(
            "Call run_topology_poll with name='code_review' and run_id='run_abcd'. "
            "Tell me the status."
        ),
    )
    result = await factory.run(tmp_path / "record", persistent=True)
    assert result.status == "paused"
    envs = read_frames(tmp_path / "record")
    assert any(
        c["payload"].get("tool") == "run_topology_poll" for c in frames_of_kind(envs, "ToolCall")
    )
    tr = frames_of_kind(envs, "ToolResult")
    ok = [r for r in tr if r["payload"].get("ok") is True]
    assert ok, f"no successful poll: {[r['payload'] for r in tr]}"
    assert stub.calls, "the stub runs owner was not asked"
    assert stub.calls[-1] == ("status", ("run_abcd",)), stub.calls
    assert "finalised" in last_reply(envs).lower() or "final" in last_reply(envs).lower(), (
        f"parent must name the finalised status; got {last_reply(envs)!r}"
    )
