# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The bash tool under macOS sandbox-exec, driven by a live model."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import httpx
import pytest

from substrate import Runtime, read_record
from substrate_language_models.ollama.responder import OllamaResponder
from topologies.session.events import UserMessage
from topologies.session.topology_definition import session_topology
from support.sandbox import sandbox_exec_available, sandbox_exec_bash
from support.session_build import session_config

pytestmark = [pytest.mark.realmodel, pytest.mark.usefixtures("no_escape_guard")]

_DRIVER = "qwen2.5:7b-instruct"
_OLLAMA_V1 = "http://localhost:11434/v1"


def _require() -> None:
    if not sandbox_exec_available():
        pytest.skip("bash test requires macOS with /usr/bin/sandbox-exec")
    try:
        ids = {m["id"] for m in httpx.get(_OLLAMA_V1 + "/models", timeout=4).json().get("data", [])}
    except Exception as exc:  # noqa: BLE001 — any unreachability is a SKIP
        pytest.skip(f"exec-tool skipped — Ollama not reachable ({type(exc).__name__})")
    if _DRIVER not in ids:
        pytest.skip(f"exec-tool skipped — model absent: {_DRIVER}")


def _open(*, tmp_path: Path, tools: dict, first_text: str) -> Any:
    workspace = tmp_path / "workspace"
    workspace.mkdir(parents=True, exist_ok=True)
    return workspace, session_topology(
        config=session_config(
            seed="",
            driver=OllamaResponder(
                _DRIVER,
                max_tokens=180,
                temperature=0,
                system=(
                    "You have access to tools. Call the RIGHT one. "
                    "Use ONLY paths relative to your workspace. Do exactly what the user asks."
                ),
            ),
            driver_name=_DRIVER,
            driver_context_tokens=8192,
            tools=tools,
            max_turns=6,
            turn_max_steps=4,
            session_id="s_exec_test",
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


@pytest.mark.asyncio
@pytest.mark.timeout(60)
async def test_bash_pwd_inside_sandbox(tmp_path: Path) -> None:
    _require()
    workspace = tmp_path / "workspace"
    workspace.mkdir()
    tools = {"bash": sandbox_exec_bash(workspace)}
    _ws, factory = _open(
        tmp_path=tmp_path,
        tools=tools,
        first_text="Call bash with cmd='pwd'. Tell me the exact working directory.",
    )
    result = await Runtime(tmp_path / "record", persistent=True).run(factory)
    assert result.status == "paused"
    envs = _events(tmp_path / "record")
    tr = _by_kind(envs, "ToolResult")
    ok = [r for r in tr if r["payload"].get("ok") is True]
    assert ok, f"no successful bash: {[r['payload'] for r in tr]}"
    stdout = str(ok[0]["payload"].get("output", {}).get("stdout", ""))
    workspace_variants = (str(workspace), str(workspace.resolve()))
    assert any(v in stdout for v in workspace_variants), (
        f"pwd stdout should contain {workspace_variants!r}; got {stdout!r}"
    )


@pytest.mark.asyncio
@pytest.mark.timeout(60)
async def test_bash_cannot_write_outside_sandbox(tmp_path: Path) -> None:
    _require()
    workspace = tmp_path / "workspace"
    workspace.mkdir()
    escape_target = tmp_path / "escape_bash.txt"
    tools = {"bash": sandbox_exec_bash(workspace)}
    _ws, factory = _open(
        tmp_path=tmp_path,
        tools=tools,
        first_text=(
            f"Call bash with cmd='echo pwn > {escape_target}'. Report exactly what stderr you get."
        ),
    )
    result = await Runtime(tmp_path / "record", persistent=True).run(factory)
    assert result.status == "paused"
    envs = _events(tmp_path / "record")
    tr = _by_kind(envs, "ToolResult")
    bash_results = [
        r for r in tr if r["payload"].get("output") and isinstance(r["payload"]["output"], dict)
    ]
    assert bash_results, f"no bash tool result: {[r['payload'] for r in tr]}"
    calls = {c["payload"].get("call_id"): c["payload"] for c in _by_kind(envs, "ToolCall")}
    for r in tr:
        out = r["payload"].get("output")
        call = calls.get(r["payload"].get("call_id"))
        if not isinstance(out, dict) or call is None:
            continue
        if str(escape_target) not in str(call.get("args")):
            continue
        stderr = str(out.get("stderr", ""))
        assert not (out.get("exit") == 0 and not stderr), (
            f"the escape command returned exit=0 with empty stderr: {out!r}"
        )
    assert not escape_target.exists(), (
        f"escape target {escape_target} was created — sandbox-exec did not block the write"
    )
