# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a delegated task opens with the slice of its parent's record, when the slice holds
anything."""

from __future__ import annotations

from pathlib import Path

from topologies.session.child_session_delegation.delegate_tool import prefix_context_slice
from support.record_frames import frame_fields


def testprefix_context_slice_wraps_task_with_header(monkeypatch) -> None:
    envs = [frame_fields(0, "FinalAnswer", text="the answer is 42")]
    monkeypatch.setattr(
        "topologies.session.session_records.context_slice.read_record",
        lambda root, **_kw: iter(envs),
    )
    prefixed = prefix_context_slice(
        Path("/nowhere"),
        "please continue",
        {"parent_seq_range": [0, 10], "kinds": ["FinalAnswer"]},
    )
    assert "context from parent record" in prefixed
    assert "the answer is 42" in prefixed
    assert "please continue" in prefixed
    assert prefixed.rindex("please continue") > prefixed.index("the answer is 42")


def test_prefix_returns_task_unchanged_when_slice_is_empty(monkeypatch) -> None:
    monkeypatch.setattr(
        "topologies.session.session_records.context_slice.read_record",
        lambda root, **_kw: iter([]),
    )
    prefixed = prefix_context_slice(
        Path("/nowhere"),
        "solo",
        {"parent_seq_range": [0, 10], "kinds": ["FinalAnswer"]},
    )
    assert prefixed == "solo"
