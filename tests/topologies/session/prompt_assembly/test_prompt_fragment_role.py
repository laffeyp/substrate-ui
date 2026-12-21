# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks the fragment of a role: its text and file, none without a role, and a failed Producer for
a role that does not exist."""

from __future__ import annotations

import asyncio
from pathlib import Path

import pytest

from substrate import RegistrationError, Runtime, read_record
from support.ci_session import calculator_ci_session
from topologies.session.prompt_assembly.roles import resolve_role_prompt
from topologies.session.prompt_assembly.roles import resolve_role_prompt_with_source
from topologies.session.prompt_assembly.roles import shipped_prompts_dir
from topologies.session.prompt_assembly.fragments import ROLE_PRECEDENCE

_SHIPPED_PROMPTS = shipped_prompts_dir()


def test_role_fragment_lands_for_reviewer(tmp_path: Path) -> None:

    async def _run() -> None:
        record_root = tmp_path / "ci"
        topology = calculator_ci_session(
            turns=("hi", "/exit"),
            session_id="s_role_reviewer",
            role="reviewer",
        )
        await Runtime(record_root).run(topology)

    asyncio.run(_run())
    envs = list(read_record(tmp_path / "ci"))
    role_frags = [
        e
        for e in envs
        if e.get("kind") == "PromptFragment" and e["payload"].get("source") == "role"
    ]
    assert len(role_frags) == 1, f"expected 1 role fragment, got {len(role_frags)}"
    payload = role_frags[0]["payload"]
    expected_text = (_SHIPPED_PROMPTS / "reviewer.md").read_text(encoding="utf-8")
    assert payload["text"] == expected_text
    assert payload["precedence"] == 0
    assert payload["provenance"]["role_name"] == "reviewer"
    assert payload["provenance"]["resolved_from"].endswith("reviewer.md")


def test_role_fragment_absent_when_role_kwarg_omitted(tmp_path: Path) -> None:

    async def _run() -> None:
        record_root = tmp_path / "ci"
        topology = calculator_ci_session(
            turns=("hi", "/exit"),
            session_id="s_no_role",
        )
        await Runtime(record_root).run(topology)

    asyncio.run(_run())
    envs = list(read_record(tmp_path / "ci"))
    role_frags = [
        e
        for e in envs
        if e.get("kind") == "PromptFragment" and e["payload"].get("source") == "role"
    ]
    assert len(role_frags) == 0


def test_role_fragment_fires_exactly_once_across_turns(tmp_path: Path) -> None:

    async def _run() -> None:
        record_root = tmp_path / "ci"
        topology = calculator_ci_session(
            turns=("a", "b", "c", "d", "/exit"),
            session_id="s_role_once",
            role="planner",
        )
        await Runtime(record_root).run(topology)

    asyncio.run(_run())
    envs = list(read_record(tmp_path / "ci"))
    role_frags = [
        e
        for e in envs
        if e.get("kind") == "PromptFragment" and e["payload"].get("source") == "role"
    ]
    assert len(role_frags) == 1


def test_role_fragment_precedence_is_zero() -> None:
    assert ROLE_PRECEDENCE == 0


def test_resolve_role_prompt_with_source_returns_text_and_path() -> None:
    text, path = resolve_role_prompt_with_source("reviewer", repo_root=None)
    expected_text = (_SHIPPED_PROMPTS / "reviewer.md").read_text(encoding="utf-8")
    assert text == expected_text
    assert path == _SHIPPED_PROMPTS / "reviewer.md"


def test_resolve_role_prompt_still_returns_text_alone() -> None:
    text = resolve_role_prompt("default", repo_root=None)
    assert text == (_SHIPPED_PROMPTS / "default.md").read_text(encoding="utf-8")


def test_nonexistent_role_raises_at_resolver() -> None:
    with pytest.raises(RegistrationError):
        resolve_role_prompt_with_source("no_such_role_2026", repo_root=None)
