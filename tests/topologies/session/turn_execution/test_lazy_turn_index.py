# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 094: boot_scan reads no record to derive turn indexes.

Regression for the 2026-10-01 measurement: the eager per-session record scan
was 6.9 of 7.1 s of boot over 3,079 sessions. The index is now derived on
first use, once per session.
"""

from __future__ import annotations

from pathlib import Path

from topologies.session.session_management.session_catalog import record_status
from topologies.session.turn_execution import queue
from support.registry_build import make_registry
import json
from substrate import BLOB_THRESHOLD_BYTES
from substrate import BlobStore
from support.record_frames import build_frame
from topologies.session.events import UserMessage


def test_turn_index_is_derived_lazily_once(tmp_path: Path, monkeypatch) -> None:
    first = make_registry(base=tmp_path)
    first.catalog.create(
        session_id="s_0123456789abcdef",
        name=None,
        driver="deterministic",
        workspace=str(tmp_path / "ws"),
        workspace_shape="flat",
        bundle=None,
        seed="0",
    )

    calls: list[Path] = []
    monkeypatch.setattr(queue, "next_turn_index_from_record", lambda root: calls.append(root) or 3)

    reborn = make_registry(base=tmp_path)
    reborn.catalog.boot_scan()
    assert calls == [], "boot_scan must not read records for turn indexes"

    assert reborn.turn_queue.next_turn_index("s_0123456789abcdef") == 3
    assert reborn.turn_queue.next_turn_index("s_0123456789abcdef") == 3
    assert len(calls) == 1, "the record is read once, on first use"

    reborn.turn_queue.advance_turn_index("s_0123456789abcdef")
    assert reborn.turn_queue.next_turn_index("s_0123456789abcdef") == 4
    assert len(calls) == 1

    assert reborn.turn_queue.next_turn_index("s_unknown") == 0


def test_turn_index_scan_redeems_only_user_message_blobs(tmp_path: Path, monkeypatch) -> None:
    root = tmp_path / "record"
    root.mkdir()
    store = BlobStore(root)
    big = "z" * (BLOB_THRESHOLD_BYTES + 1)
    user_ref = store.put(json.dumps({"text": big, "turn_index": 1}).encode())
    composed_ref = store.put(json.dumps({"prompt": big}).encode())
    frames = [
        build_frame(0, UserMessage.__name__, {"text": "q", "turn_index": 0}),
        build_frame(
            1,
            UserMessage.__name__,
            {"$blob": user_ref.sha256, "bytes": user_ref.bytes},
        ),
        build_frame(
            2,
            "PromptComposed",
            {"$blob": composed_ref.sha256, "bytes": composed_ref.bytes},
        ),
    ]
    (root / "events-000001.jsonl").write_bytes(b"".join(frames))

    redeemed: list[object] = []
    real = record_status.resolve_blob_payload

    def counting(payload, record_root):
        out = real(payload, record_root)
        if payload is not out:
            redeemed.append(payload)
        return out

    monkeypatch.setattr(record_status, "resolve_blob_payload", counting)
    fetched: list[str] = []
    real_get = BlobStore.get

    def counting_get(self, ref):
        fetched.append(ref.sha256)
        return real_get(self, ref)

    monkeypatch.setattr(BlobStore, "get", counting_get)

    assert record_status.next_turn_index_from_record(root) == 2
    assert fetched == [user_ref.sha256], "only the UserMessage blob is read from the store"
    assert len(redeemed) == 1
