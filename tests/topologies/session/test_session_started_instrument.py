# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that a session records one `SessionStarted`, with every field set."""

from __future__ import annotations

import asyncio
from pathlib import Path

from substrate_language_models.deterministic_responder import DeterministicResponder
from topologies.session.events import SessionStarted
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from support.session_build import session_config
from support.record_frames import read_frames


def _drive_session(tmp_path: Path) -> Path:

    async def _go() -> None:
        record_root = tmp_path / "record"
        record_root.mkdir(parents=True, exist_ok=True)
        driver = DeterministicResponder(seed=42)
        first_turn = UserMessage(
            text="hello",
            turn_index=0,
            assembled_prompt="hello",
            slash_source="daemon",
        )
        topo = SessionTopology(
            config=session_config(
                driver=driver,
                context_window=8192,
                max_output_tokens=4096,
                seed="You are a helper.",
                tools={},
                session_id="s_test_240",
                workspace_path=str(tmp_path / "workspace"),
                bundle="session",
                first_turn_user_message=first_turn,
            )
        )
        await topo.run(record_root, persistent=True)

    asyncio.run(_go())
    return tmp_path / "record"


def test_session_started_fires_exactly_once(tmp_path: Path) -> None:
    record_root = _drive_session(tmp_path)
    envelopes = read_frames(record_root)
    session_starts = [e for e in envelopes if e.get("kind") == "SessionStarted"]
    assert len(session_starts) == 1, (
        f"expected exactly one SessionStarted; got {len(session_starts)}. "
        f"Kinds on record: {[e.get('kind') for e in envelopes]}"
    )


def test_session_started_payload_carries_every_schema_field(tmp_path: Path) -> None:
    record_root = _drive_session(tmp_path)
    envelopes = read_frames(record_root)
    ss = next(e for e in envelopes if e.get("kind") == "SessionStarted")
    payload = ss.get("payload", {})
    for field in SessionStarted.__struct_fields__:
        assert field in payload, (
            f"SessionStarted payload missing field {field!r}; got {sorted(payload.keys())}"
        )
    assert payload["session_id"] == "s_test_240"
    assert payload["driver_model"] == "deterministic"
    assert payload["context_window"] == 8192
    assert payload["max_output_tokens"] == 4096
    assert payload["seed"] == "You are a helper."
    assert payload["workspace_shape"] == "flat"
    assert payload["bundle"] == "session"
    assert payload["parent_session_id"] is None
    assert payload["parent_seq_at_call"] is None


def test_session_started_lands_early_before_user_message(tmp_path: Path) -> None:
    record_root = _drive_session(tmp_path)
    envelopes = read_frames(record_root)
    ss_seq = next(e["seq"] for e in envelopes if e.get("kind") == "SessionStarted")
    um_seq = next(e["seq"] for e in envelopes if e.get("kind") == "UserMessage")
    assert ss_seq < um_seq, (
        f"SessionStarted at seq {ss_seq} must precede UserMessage at seq {um_seq}"
    )
