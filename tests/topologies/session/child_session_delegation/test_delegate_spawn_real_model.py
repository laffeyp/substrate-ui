# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A live model delegates a task and tells where the child's record is."""

from __future__ import annotations

from pathlib import Path

import pytest
from substrate_language_models.deterministic_responder import DeterministicResponder
from topologies.session.events import UserMessage
from topologies.session.child_session_delegation.delegate_tool import make_delegate
from support.live_tool_session import DRIVER
from support.live_tool_session import open_tool_session
from support.registry_build import delegate_owners
from support.registry_build import make_registry
from support.record_frames import frames_of_kind
from support.record_frames import read_frames
from support.session_turns import last_reply
from support.live_models import require_models
from substrate import Topology
from topologies.session.topology import SessionTopology
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from support.session_build import session_config

pytestmark = [pytest.mark.realmodel, pytest.mark.usefixtures("no_escape_guard")]


@pytest.mark.asyncio
@pytest.mark.timeout(90)
async def test_delegate_child_returns_and_parent_quotes_it(tmp_path: Path) -> None:
    require_models(DRIVER)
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
    _, factory = open_tool_session(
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
