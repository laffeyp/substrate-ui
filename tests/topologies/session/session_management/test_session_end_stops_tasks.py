# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the end of a session stops its background tasks."""

from __future__ import annotations

from pathlib import Path

from substrate_tools.background_tasks import TaskTable
from substrate_tools.shell_tool import Bash, bash
from substrate import substrate_home
from support.session_build import session_config
from substrate_testing.tool_arguments import positional
from substrate_language_models.deterministic_responder import DeterministicResponder
from topologies.session.events import SessionEndRequested
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from support.registry_build import make_registry
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from substrate import Topology


def test_6_session_end_and_delete_stop_the_sessions_tasks(tmp_path: Path) -> None:
    def factory(m: SessionManifest, first: UserMessage | None = None) -> Topology:
        return SessionTopology(
            config=session_config(
                driver=DeterministicResponder(seed=0),
                tools={},
                turn_max_steps=4,
                session_id=m.session_id,
                workspace_path=m.workspace,
                first_turn_user_message=first,
            )
        )

    reg = make_registry(base=tmp_path / "sessions", session_topology_factory=factory)
    tasks = TaskTable(substrate_home() / "bash")
    reg.end_callbacks.register(lambda sid, because: tasks.stop_owner(sid, because))
    for sid, how in (("s_00000000000000e1", "end"), ("s_00000000000000d1", "delete")):
        reg.catalog.create(
            session_id=sid,
            name=None,
            driver="deterministic",
            workspace=str(tmp_path),
            workspace_shape="flat",
            bundle=None,
            seed="",
        )
        reg.dispatcher.turn_sync(
            sid, UserMessage(text="hi", turn_index=0, assembled_prompt="hi", slash_source="user")
        )
        r = bash(tmp_path, sid, tasks, positional(Bash, ["sleep 30", None, True]))
        if how == "end":
            reg.dispatcher.turn_sync(sid, SessionEndRequested(session_id=sid, source="user"))
            because = "its session ended"
        else:
            reg.removal.delete(sid)
            because = "its session was deleted"
        task = tasks.get(sid, r["task_id"])
        assert task.poll() == "stopped" and task.stopped_because == because, how
