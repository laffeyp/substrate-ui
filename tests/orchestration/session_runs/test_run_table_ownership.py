# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Card 447 (inverted by card 503): the held-run table is the daemon's, not a module global and not
the registry's.

The invariant: the run tool a session is built with, the model step's drain, the daemon's listing
and the end-of-session callback the owner registers on the registry hold the SAME `RunTable`, so a
run a session starts is listed, reported once at the next step, and stopped when the session ends.
"""

from __future__ import annotations

import subprocess
import time
from pathlib import Path
from typing import Any

import pytest

from substrate.models.deterministic_responder import DeterministicResponder
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.build_and_review_runs import run_table
from topologies.session.build_and_review_runs import run_tool
from topologies.session.build_and_review_runs.run_specification import RunSpec
from topologies.session.events import SessionEndRequested
from topologies.session.events import UserMessage
from topologies.session.events import RunSession
from topologies.session.topology_definition import session_topology
from topologies.session.session_vocabulary.kinds import RunRole
from topologies.session.session_management.sessions import Sessions
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from substrate.tools.background_tasks import TaskTable
from substrate.installation.home import substrate_home
from substrate.tools.suite import file_and_shell_suite
from topologies.session.session_vocabulary.kinds import SUBSTRATE_LAUNCH_VARS
from topologies.session.workspace_access.git_rules import ensure_repository
from support.session_build import session_config
from substrate.testing_support.tool_arguments import run_decoded
from support.registry_build import make_registry

pytestmark = pytest.mark.filterwarnings(r"ignore:session_topology\(record_root=None\)")

WRITE_AND_COMMIT = [("write_file", ["b.txt", "b\n"]), ("bash", ["git add -A && git commit -qm b"])]
SLOW = [("bash", ["sleep 30"])]

_TABLES: list[run_table.RunTable] = []


def _registry(
    tmp_path: Path, name: str, tools: dict[str, Any]
) -> tuple[Sessions, run_table.RunTable]:
    runs = run_table.RunTable()

    def factory(m: SessionManifest, first: Any = None) -> Any:
        tools[m.session_id] = run_tool.make_run_tool(ParentLink(m.session_id), runs)
        return session_topology(
            config=session_config(
                driver=DeterministicResponder(seed=0),
                tools={"run": tools[m.session_id]},
                turn_max_steps=4,
                session_id=m.session_id,
                workspace_path=m.workspace,
                first_turn_user_message=first,
                runs=runs,
            )
        )

    reg = make_registry(base=tmp_path / name, session_topology_factory=factory)
    reg.end_callbacks.register(lambda sid, _because: runs.stop_runs_of(ParentLink(sid)))
    _TABLES.append(runs)
    return reg, runs


@pytest.fixture(autouse=True)
def _cleanup() -> Any:
    yield
    while _TABLES:
        runs = _TABLES.pop()
        for parent in list(runs._runs):
            runs.stop_runs_of(parent)


def _open(reg: Sessions, tmp_path: Path, sid: str) -> None:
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


def _start_run(
    runs: run_table.RunTable, tmp_path: Path, sid: str, run_id: str, script: Any
) -> None:
    repo = tmp_path / f"repo_{run_id}"
    repo.mkdir()
    (repo / "a.txt").write_text("a\n")
    ensure_repository(repo)
    base = subprocess.run(
        ["git", "-C", str(repo), "rev-parse", "HEAD"], capture_output=True, text=True, check=True
    ).stdout.strip()
    worker = session_topology(
        config=session_config(
            driver=DeterministicResponder(seed=0),
            tools=file_and_shell_suite(
                repo,
                owner="test",
                tasks=TaskTable(substrate_home() / "bash"),
                environment_exclusions=SUBSTRATE_LAUNCH_VARS,
            ),
            session_id=f"s_{run_id}",
            workspace_path=str(repo),
            script=script,
            run=RunSpec(worktree=repo, base=base, first_message="add b.txt"),
        )
    )
    root = tmp_path / f"rec_{run_id}"
    sessions = [RunSession(session_id=f"s_{run_id}", role=RunRole.WORKER, record_root=str(root))]
    runs.start(ParentLink(sid), run_id, "build", sessions, worker, root)


def _wait(runs: run_table.RunTable, parent: ParentLink, run_id: str) -> None:
    deadline = time.monotonic() + 60
    while runs.running(parent, run_id):
        assert time.monotonic() < deadline, "the run did not end"
        time.sleep(0.05)


def test_the_module_global_is_gone(tmp_path: Path) -> None:
    assert not hasattr(run_table, "TABLE")
    assert not hasattr(make_registry(base=tmp_path / "sessions"), "runs")


def test_a_run_a_session_starts_is_listed_and_stopped_when_the_session_ends(
    tmp_path: Path,
) -> None:
    tools: dict[str, Any] = {}
    reg, runs = _registry(tmp_path, "sessions", tools)
    sid = "s_00000000000447e1"
    _open(reg, tmp_path, sid)
    _start_run(runs, tmp_path, sid, "r_447a", SLOW)
    (row,) = runs.listing(ParentLink(sid))
    assert row["run_id"] == "r_447a" and row["running"] is True
    tool = tools[sid]
    assert run_decoded(tool, [{"run_id": "r_447a", "action": "events"}])["events"] is not None
    reg.dispatcher.turn_sync(sid, SessionEndRequested(session_id=sid, source="user"))
    _wait(runs, ParentLink(sid), "r_447a")
    (row,) = runs.listing(ParentLink(sid))
    assert row["outcome"] == "stopped"


def test_a_run_a_session_starts_is_stopped_when_the_session_is_deleted(tmp_path: Path) -> None:
    tools: dict[str, Any] = {}
    reg, runs = _registry(tmp_path, "sessions", tools)
    sid = "s_00000000000447d1"
    _open(reg, tmp_path, sid)
    _start_run(runs, tmp_path, sid, "r_447b", SLOW)
    reg.removal.delete(sid)
    _wait(runs, ParentLink(sid), "r_447b")
    assert runs.listing(ParentLink(sid))[0]["outcome"] == "stopped"


def test_the_run_tool_stops_the_run_the_session_started(tmp_path: Path) -> None:
    tools: dict[str, Any] = {}
    reg, runs = _registry(tmp_path, "sessions", tools)
    sid = "s_00000000000447f1"
    _open(reg, tmp_path, sid)
    _start_run(runs, tmp_path, sid, "r_447c", SLOW)
    assert run_decoded(tools[sid], [{"run_id": "r_447c", "action": "stop"}])["ok"] is True
    _wait(runs, ParentLink(sid), "r_447c")
    assert runs.listing(ParentLink(sid))[0]["outcome"] == "stopped"


def test_the_model_step_drains_the_end_from_the_registrys_table(tmp_path: Path) -> None:
    tools: dict[str, Any] = {}
    reg, runs = _registry(tmp_path, "sessions", tools)
    sid = "s_00000000000447c1"
    _open(reg, tmp_path, sid)
    _start_run(runs, tmp_path, sid, "r_447d", WRITE_AND_COMMIT)
    _wait(runs, ParentLink(sid), "r_447d")
    reg.dispatcher.turn_sync(
        sid, UserMessage(text="and?", turn_index=1, assembled_prompt="and?", slash_source="user")
    )
    assert runs.drain_ended(ParentLink(sid)) == []


def test_two_registries_hold_independent_tables(tmp_path: Path) -> None:
    tools_a: dict[str, Any] = {}
    tools_b: dict[str, Any] = {}
    reg_a, runs_a = _registry(tmp_path, "a", tools_a)
    reg_b, runs_b = _registry(tmp_path, "b", tools_b)
    assert runs_a is not runs_b
    sid = "s_00000000000447a1"
    _open(reg_a, tmp_path, sid)
    _open(reg_b, tmp_path, sid)
    _start_run(runs_a, tmp_path, sid, "r_447e", SLOW)
    assert runs_b.listing(ParentLink(sid)) == []
    reg_b.dispatcher.turn_sync(sid, SessionEndRequested(session_id=sid, source="user"))
    assert runs_a.running(ParentLink(sid), "r_447e"), (
        "ending the session in registry B left A's run alone"
    )


def test_a_run_tool_built_without_a_table_gets_its_own_fresh_one() -> None:
    one, two = run_tool.make_run_tool(ParentLink("o")), run_tool.make_run_tool(ParentLink("o"))
    with pytest.raises(ValueError, match="this session has no runs"):
        run_decoded(one, [{"run_id": "r_x", "action": "stop"}])
    assert one is not two
