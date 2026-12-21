# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The run_topology and run_topology_poll tools driven by a live model against a stub daemon
client."""

from __future__ import annotations

from pathlib import Path

import pytest

from backend.applications.one_shot_runs import RunReport
from stub_runs import Started, StubRuns
from topologies.session.session_tools.run_topology import make_run_topology
from topologies.session.session_tools.run_topology import make_run_topology_poll
from support.live_tool_session import open_tool_session
from support.record_frames import frames_of_kind
from support.record_frames import read_frames
from support.session_turns import last_reply
from support.live_models import require_models
from support.live_tool_session import DRIVER

pytestmark = [pytest.mark.realmodel, pytest.mark.usefixtures("no_escape_guard")]


@pytest.mark.asyncio
@pytest.mark.timeout(60)
async def test_run_topology_dispatches_via_stub_runs(tmp_path: Path) -> None:
    require_models(DRIVER)
    record_root = tmp_path / "records" / "code_review-run_1234.record"
    stub = StubRuns(started=Started("run_1234", record_root, "running"))
    tools = {"run_topology": make_run_topology(stub)}
    _, factory = open_tool_session(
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
    require_models(DRIVER)
    record_root = tmp_path / "records" / "run_1234.record"
    stub = StubRuns(report=RunReport("run_abcd", "finalised", record_root, 0.0, {"answer": "42"}))
    tools = {"run_topology_poll": make_run_topology_poll(stub)}
    _, factory = open_tool_session(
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
