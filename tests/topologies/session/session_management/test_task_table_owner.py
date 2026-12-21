# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the tools of a session and the cleanup at its end hold one `TaskTable`, so that a
task the session starts stops when the session ends."""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import Any


from substrate_language_models.deterministic_responder import DeterministicResponder
from topologies.session.events import SessionEndRequested
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from topologies.session.session_management.sessions import Sessions
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from substrate_tools import background_tasks
from substrate_tools.background_tasks import TaskTable
from substrate_tools.suite import file_and_shell_suite
from topologies.session.session_vocabulary.kinds import SUBSTRATE_LAUNCH_VARS
from substrate_testing.background_task_start import start_background_task
from support.session_build import session_config
from support.registry_build import make_registry, open_with_one_turn
from substrate import Topology


def _registry(base: Path, tasks: TaskTable, suites: dict[str, dict[str, Any]]) -> Sessions:
    def factory(m: SessionManifest, first: UserMessage | None = None) -> Topology:
        suite = file_and_shell_suite(
            Path(m.workspace),
            owner=m.session_id,
            tasks=tasks,
            environment_exclusions=SUBSTRATE_LAUNCH_VARS,
        )
        suites[m.session_id] = suite
        return SessionTopology(
            config=session_config(
                driver=DeterministicResponder(seed=0),
                tools={k: suite[k] for k in ("bash", "bash_output", "bash_stop", "bash_tasks")},
                turn_max_steps=4,
                session_id=m.session_id,
                workspace_path=m.workspace,
                first_turn_user_message=first,
                tasks=tasks,
            )
        )

    reg = make_registry(base=base, session_topology_factory=factory)
    reg.end_callbacks.register(lambda sid, because: tasks.stop_owner(sid, because))
    return reg


def test_the_module_global_is_gone(tmp_path: Path) -> None:
    assert not hasattr(background_tasks, "TABLE")
    assert not hasattr(make_registry(base=tmp_path / "sessions"), "tasks")


def test_a_task_a_session_starts_is_stopped_when_the_session_ends(
    tmp_path: Path, new_task_table: Callable[[], TaskTable]
) -> None:
    suites: dict[str, dict[str, Any]] = {}
    tasks = new_task_table()
    reg = _registry(tmp_path / "sessions", tasks, suites)
    sid = "s_00000000000446e1"
    open_with_one_turn(reg, tmp_path, sid)
    task_id = start_background_task(suites[sid])
    task = tasks.get(sid, task_id)
    assert task.poll() == "running"
    reg.dispatcher.turn_sync(sid, SessionEndRequested(session_id=sid, source="user"))
    assert task.poll() == "stopped" and task.stopped_because == "its session ended"


def test_a_task_a_session_starts_is_stopped_when_the_session_is_deleted(
    tmp_path: Path, new_task_table: Callable[[], TaskTable]
) -> None:
    suites: dict[str, dict[str, Any]] = {}
    tasks = new_task_table()
    reg = _registry(tmp_path / "sessions", tasks, suites)
    sid = "s_00000000000446d1"
    open_with_one_turn(reg, tmp_path, sid)
    task = tasks.get(sid, start_background_task(suites[sid]))
    reg.removal.delete(sid)
    assert task.poll() == "stopped" and task.stopped_because == "its session was deleted"


def test_bash_output_stop_and_tasks_reach_the_task_bash_started(
    tmp_path: Path, new_task_table: Callable[[], TaskTable]
) -> None:
    suites: dict[str, dict[str, Any]] = {}
    tasks = new_task_table()
    reg = _registry(tmp_path / "sessions", tasks, suites)
    sid = "s_00000000000446f1"
    open_with_one_turn(reg, tmp_path, sid)
    suite = suites[sid]
    task_id = start_background_task(suite, "echo seen-446; sleep 30")
    listed = suite["bash_tasks"].run(suite["bash_tasks"].args_type())
    assert [t["task_id"] for t in listed] == [task_id]
    out = suite["bash_output"].run(suite["bash_output"].args_type(task_id))
    assert out["task_id"] == task_id and out["status"] == "running"
    stopped = suite["bash_stop"].run(suite["bash_stop"].args_type(task_id))
    assert stopped["status"] == "stopped" and stopped["stopped_because"] == "stopped with bash_stop"
    assert tasks.get(sid, task_id).describe()["status"] == "stopped"


def test_two_registries_hold_independent_tables(
    tmp_path: Path, new_task_table: Callable[[], TaskTable]
) -> None:
    suites_a: dict[str, dict[str, Any]] = {}
    suites_b: dict[str, dict[str, Any]] = {}
    tasks_a, tasks_b = new_task_table(), new_task_table()
    reg_a = _registry(tmp_path / "a", tasks_a, suites_a)
    reg_b = _registry(tmp_path / "b", tasks_b, suites_b)
    assert tasks_a is not tasks_b
    sid = "s_00000000000446a1"
    open_with_one_turn(reg_a, tmp_path, sid)
    open_with_one_turn(reg_b, tmp_path, sid)
    task_a = tasks_a.get(sid, start_background_task(suites_a[sid]))
    assert tasks_b.tasks_of(sid) == []
    reg_b.dispatcher.turn_sync(sid, SessionEndRequested(session_id=sid, source="user"))
    assert task_a.poll() == "running", "ending the session in registry B left A's task alone"
