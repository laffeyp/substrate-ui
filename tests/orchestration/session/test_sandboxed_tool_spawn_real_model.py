# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The delegate, run_topology and run_topology_poll tools driven by a live model against a stub
daemon client."""

from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace
from typing import Any

import httpx
import pytest

from backend.applications.one_shot_runs import RunReport
from topologies.session.session_records.session_record import turn_replies
from substrate import Runtime, read_record
from topologies.session.session_tools.run_topology import make_run_topology
from topologies.session.session_tools.run_topology import make_run_topology_poll
from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate_language_models.ollama.responder import OllamaResponder
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from topologies.session.child_session_delegation.delegate_tool import make_delegate
from support.session_build import session_config
from support.registry_build import delegate_owners

pytestmark = [pytest.mark.realmodel, pytest.mark.usefixtures("no_escape_guard")]

_DRIVER = "qwen2.5:7b-instruct"
_OLLAMA_V1 = "http://localhost:11434/v1"


def _require_model() -> None:
    try:
        ids = {m["id"] for m in httpx.get(_OLLAMA_V1 + "/models", timeout=4).json().get("data", [])}
    except Exception as exc:  # noqa: BLE001 — any unreachability is a SKIP
        pytest.skip(f"spawn-tool skipped — Ollama not reachable ({type(exc).__name__})")
    if _DRIVER not in ids:
        pytest.skip(f"spawn-tool skipped — model absent: {_DRIVER}")


def _open(*, tmp_path: Path, tools: dict, first_text: str) -> Any:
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


def _events(root: Path) -> list[dict]:
    return list(read_record(root))


def _by_kind(envs: list[dict], kind: str) -> list[dict]:
    return [e for e in envs if e["kind"] == kind]


def _last_answer(envs: list[dict]) -> str:
    finals = turn_replies(envs)
    return finals[-1][1] if finals else ""


@pytest.mark.asyncio
@pytest.mark.timeout(90)
async def test_delegate_child_returns_and_parent_quotes_it(tmp_path: Path) -> None:
    _require_model()
    workspace = tmp_path / "workspace"
    workspace.mkdir()
    from support.registry_build import make_registry
    from topologies.session.session_management.session_catalog.manifest import SessionManifest

    def _child(m: SessionManifest, first: Any = None) -> Any:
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
    result = await Runtime(tmp_path / "record", persistent=True).run(factory)
    assert result.status == "paused"
    envs = _events(tmp_path / "record")
    assert any(c["payload"].get("tool") == "delegate" for c in _by_kind(envs, "ToolCall"))
    tr = _by_kind(envs, "ToolResult")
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
    answer = _last_answer(envs)
    fragment = Path(child_root).name
    assert fragment in answer or "child" in answer.lower(), (
        f"parent must quote the child_root; got answer={answer!r}, child_root={child_root!r}"
    )


class _StubRuns:
    def __init__(self, *, record_dir: Path) -> None:
        self.run_topology_calls: list[dict] = []
        self.topology_status_calls: list[dict] = []
        self._record_dir = record_dir

    def is_composite(self, name: str) -> bool:
        return False

    def start(
        self,
        name: str,
        inputs: dict[str, Any],
        await_completion: bool,
        timeout_seconds: float | None = None,
    ) -> Any:
        self.run_topology_calls.append(
            {"application_name": name, "inputs": inputs, "await_completion": await_completion}
        )
        return SimpleNamespace(
            run_id="run_1234",
            status="running",
            record_root=self._record_dir / f"{name}-run_1234.record",
        )

    def start_composite(self, name: str, inputs: dict[str, Any]) -> object:
        raise AssertionError("no composite here")

    def status(self, run_id: str) -> Any:
        self.topology_status_calls.append({"run_id": run_id})
        return RunReport(
            run_id=run_id,
            status="finalised",
            record_root=self._record_dir / "run_1234.record",
            elapsed_seconds=0.0,
            output={"answer": "42"},
        )


@pytest.mark.asyncio
@pytest.mark.timeout(60)
async def test_run_topology_dispatches_via_stub_runs(tmp_path: Path) -> None:
    _require_model()
    stub = _StubRuns(record_dir=tmp_path / "records")
    tools = {"run_topology": make_run_topology(stub)}
    _ws, factory = _open(
        tmp_path=tmp_path,
        tools=tools,
        first_text=(
            "Call run_topology with name='code_review' and inputs={'pr': 1}. "
            "Then tell me the run_id it returned."
        ),
    )
    result = await Runtime(tmp_path / "record", persistent=True).run(factory)
    assert result.status == "paused"
    envs = _events(tmp_path / "record")
    assert any(c["payload"].get("tool") == "run_topology" for c in _by_kind(envs, "ToolCall"))
    tr = _by_kind(envs, "ToolResult")
    ok = [r for r in tr if r["payload"].get("ok") is True]
    assert ok, f"no successful run_topology: {[r['payload'] for r in tr]}"
    assert stub.run_topology_calls, "the stub runs owner was not called"
    call = stub.run_topology_calls[-1]
    assert call["application_name"] == "code_review", call
    assert call["inputs"].get("pr") == 1, call
    assert "run_1234" in _last_answer(envs), _last_answer(envs)


@pytest.mark.asyncio
@pytest.mark.timeout(60)
async def test_run_topology_poll_reads_status_via_stub(tmp_path: Path) -> None:
    _require_model()
    stub = _StubRuns(record_dir=tmp_path / "records")
    tools = {"run_topology_poll": make_run_topology_poll(stub)}
    _ws, factory = _open(
        tmp_path=tmp_path,
        tools=tools,
        first_text=(
            "Call run_topology_poll with name='code_review' and run_id='run_abcd'. "
            "Tell me the status."
        ),
    )
    result = await Runtime(tmp_path / "record", persistent=True).run(factory)
    assert result.status == "paused"
    envs = _events(tmp_path / "record")
    assert any(c["payload"].get("tool") == "run_topology_poll" for c in _by_kind(envs, "ToolCall"))
    tr = _by_kind(envs, "ToolResult")
    ok = [r for r in tr if r["payload"].get("ok") is True]
    assert ok, f"no successful poll: {[r['payload'] for r in tr]}"
    assert stub.topology_status_calls, "stub daemon poll was not called"
    call = stub.topology_status_calls[-1]
    assert call["run_id"] == "run_abcd", call
    assert "finalised" in _last_answer(envs).lower() or "final" in _last_answer(envs).lower(), (
        f"parent must name the finalised status; got {_last_answer(envs)!r}"
    )
