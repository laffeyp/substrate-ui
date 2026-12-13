# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 217a invariant — the first turn on an empty record uses `Runtime.run`,
not `Runtime.resume`.

The dispatch shape sprint 217a introduced:

  - empty record (no directory OR directory with zero envelopes)
    → `turn_sync` composes the topology with `first_turn_user_message` and
      calls `Runtime.run(topology)`. The record opens at
      `substrate.RunStarted@seq=0`; the `session_open` producer emits the
      first `UserMessage@seq=1` (or the next seq the kernel assigns for the
      first non-substrate envelope).
  - populated record → `Runtime.resume`.
  - torn record (read raises) → `TornRecordOnResume`; the daemon refuses
    both primitives; manifest transitions to `"interrupted"`.

Before 217a, `Runtime.resume` fired on both the empty and the populated
case. On an empty root, the resume start saw `max_seq == -1`, injected
the resume event as the first envelope, and the record opened at seq 0
with `UserMessage` — no `substrate.RunStarted` at all. Finding 16 in the
piece-B review named this.

The compose is verified end-to-end elsewhere; this file locks the
invariant so a regression that flips `record_state` or reverts the
branch fails a named test rather than a downstream one.
"""

from __future__ import annotations

import functools

from pathlib import Path

import pytest
from substrate_boundary import api  # noqa: E402
from orchestration.sessions import Sessions
from orchestration.registry.record_status import record_state  # noqa: E402
from orchestration.turns.dispatcher import FreshSessionRequiresUserMessage, TornRecordOnResume  # noqa: E402
from substrate_boundary import SessionEndRequested, UserMessage  # noqa: E402

import server  # noqa: E402
from orchestration.opening.from_manifest import topology_from_manifest  # noqa: E402
from support.registry_build import make_registry  # noqa: E402


@pytest.fixture
def registry(app: server.App, tmp_path: Path) -> Sessions:
    sessions = make_registry(
        base=tmp_path,
        session_topology_factory=functools.partial(topology_from_manifest, app.opening),
    )
    app.sessions = sessions
    return sessions


_COUNTER = 0


def _create_deterministic(registry: Sessions, tmp_path: Path) -> str:
    global _COUNTER
    _COUNTER += 1
    sid = f"s_test_{_COUNTER:03d}"
    m = registry.catalog.create(
        session_id=sid,
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "wsp"),
        workspace_shape="flat",
        bundle=None,
        seed="",
    )
    return m.session_id


def test_empty_record_first_turn_opens_with_runstarted_at_seq_0(
    registry: Sessions, tmp_path: Path
) -> None:
    sid = _create_deterministic(registry, tmp_path)
    manifest = registry.catalog.get(sid)
    assert manifest is not None
    record_root = Path(manifest.record_root)
    assert not record_root.exists(), "fresh session must not have a record dir yet"

    registry.dispatcher.turn_sync(
        sid,
        resume_event=UserMessage(
            text="hello", turn_index=0, assembled_prompt="hello", slash_source="user"
        ),
        timeout_seconds=30.0,
    )

    envs = list(api.read_record(record_root))
    assert envs, "record must have envelopes after the first turn"
    first = envs[0]
    assert first["seq"] == 0, f"first envelope must be seq=0, got {first['seq']}"
    assert first["kind"] == api.RUN_STARTED, (
        f"first envelope must be substrate.RunStarted, got {first['kind']!r}. "
        f"pre-217a regression: Runtime.resume on empty record wrote UserMessage@0."
    )
    um_seqs = [int(e["seq"]) for e in envs if "UserMessage" in str(e.get("kind", ""))]
    assert um_seqs, "first-turn UserMessage did not land on the record"
    assert min(um_seqs) > 0, "UserMessage must not be the seq-0 envelope"


def test_fresh_session_rejects_non_user_message(registry: Sessions, tmp_path: Path) -> None:
    sid = _create_deterministic(registry, tmp_path)
    with pytest.raises(FreshSessionRequiresUserMessage):
        registry.dispatcher.turn_sync(
            sid,
            resume_event=SessionEndRequested(session_id=sid, source="daemon_shutdown"),
            timeout_seconds=10.0,
        )


def test_torn_record_raises_typed_and_flips_status_to_interrupted(
    registry: Sessions, tmp_path: Path
) -> None:
    sid = _create_deterministic(registry, tmp_path)
    registry.dispatcher.turn_sync(
        sid,
        resume_event=UserMessage(
            text="hello", turn_index=0, assembled_prompt="hello", slash_source="user"
        ),
        timeout_seconds=30.0,
    )
    record_root = Path(registry.catalog.get(sid).record_root)
    assert record_state(record_root)[0] == "has_envelopes"
    hot = next(record_root.glob("events-*.open.jsonl"))
    sealed = hot.with_name(hot.name.replace(".open", ""))
    sealed.write_bytes(hot.read_bytes() + b'{"crc":"0000')
    hot.unlink()

    with pytest.raises(TornRecordOnResume):
        registry.dispatcher.turn_sync(
            sid,
            resume_event=UserMessage(
                text="second", turn_index=1, assembled_prompt="second", slash_source="user"
            ),
            timeout_seconds=10.0,
        )
    assert registry.catalog.get(sid).status == "interrupted"


def test_populated_record_uses_resume_not_run(registry: Sessions, tmp_path: Path) -> None:
    sid = _create_deterministic(registry, tmp_path)
    for i, text in enumerate(("hello", "again")):
        registry.dispatcher.turn_sync(
            sid,
            resume_event=UserMessage(
                text=text, turn_index=i, assembled_prompt=text, slash_source="user"
            ),
            timeout_seconds=30.0,
        )
    envs = list(api.read_record(Path(registry.catalog.get(sid).record_root)))
    starts = [e for e in envs if e["kind"] == api.RUN_STARTED]
    assert len(starts) == 1, (
        f"expected exactly one RunStarted after two turns; got {len(starts)}. "
        f"Two would mean turn 2 dispatched Runtime.run instead of Runtime.resume."
    )
