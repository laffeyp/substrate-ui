# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the schema of `delegate` names every argument it takes, refuses any other, and
reaches a model with its mark for arguments handed on whole."""

from __future__ import annotations

from pathlib import Path

import pytest

from topologies.session.child_session_delegation.delegate_tool import make_delegate
from substrate_tools.tool_arguments import named_to_positional, ollama_tools
from substrate_testing.tool_arguments import run_decoded
from support.registry_build import delegate_owners, make_registry


def _suite(root: Path) -> dict:
    registry = make_registry(base=root / "sessions", session_topology_factory=lambda *a: None)
    return {"delegate": make_delegate(**delegate_owners(registry), parent_session_id="s_parent")}


def test_schema_declares_all_six_properties(tmp_path: Path) -> None:
    suite = _suite(tmp_path)
    props = suite["delegate"].schema["properties"]
    assert set(props) == {
        "task",
        "model",
        "child_session_name",
        "context",
        "timeout_seconds",
        "children",
    }


def test_only_task_is_required(tmp_path: Path) -> None:
    suite = _suite(tmp_path)
    assert suite["delegate"].schema["required"] == ["task"]


def test_x_args_passthrough_marker_set(tmp_path: Path) -> None:
    suite = _suite(tmp_path)
    assert suite["delegate"].schema.get("x-args-passthrough") is True


def test_ollama_tools_exposes_all_six_fields_to_native_calling(tmp_path: Path) -> None:
    suite = _suite(tmp_path)
    tools_wire = ollama_tools(suite)
    delegate_wire = next(t for t in tools_wire if t["function"]["name"] == "delegate")
    props = delegate_wire["function"]["parameters"]["properties"]
    assert set(props) == {
        "task",
        "model",
        "child_session_name",
        "context",
        "timeout_seconds",
        "children",
    }


def test_named_to_positional_hands_delegate_a_single_dict(tmp_path: Path) -> None:
    suite = _suite(tmp_path)
    positional = named_to_positional(
        "delegate",
        {"task": "hi", "timeout_seconds": 30, "children": [{"task": "a"}]},
        suite,
    )
    assert len(positional) == 1
    assert isinstance(positional[0], dict)
    assert positional[0] == {
        "task": "hi",
        "timeout_seconds": 30,
        "children": [{"task": "a"}],
    }


def test_named_to_positional_preserves_optional_gap_that_would_otherwise_drop(
    tmp_path: Path,
) -> None:
    suite = _suite(tmp_path)
    positional = named_to_positional("delegate", {"task": "hi", "timeout_seconds": 45}, suite)
    assert positional == [{"task": "hi", "timeout_seconds": 45}]


def test_a_call_with_baseline_is_refused(tmp_path: Path) -> None:
    suite = _suite(tmp_path)
    with pytest.raises(ValueError, match="baseline"):
        run_decoded(suite["delegate"], [{"task": "hi", "baseline": {"foo": "bar"}}])
