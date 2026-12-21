# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks the next turn's index as a scan of the record finds it."""

from __future__ import annotations

import json
from pathlib import Path

from substrate import BLOB_THRESHOLD_BYTES
from substrate import BlobStore
from topologies.session.events import UserMessage
from topologies.session.session_management.session_catalog import record_status
from topologies.session.session_vocabulary.kinds import CONTINUED_SLASH_SOURCE
from support.record_frames import build_frame


def test_turn_index_scan_redeems_only_user_message_blobs(tmp_path: Path, monkeypatch) -> None:
    root = tmp_path / "record"
    root.mkdir()
    store = BlobStore(root)
    big = "z" * (BLOB_THRESHOLD_BYTES + 1)
    user_blob = store.put(json.dumps({"text": big, "turn_index": 1}).encode())
    composed_blob = store.put(json.dumps({"prompt": big}).encode())
    frames = [
        build_frame(0, UserMessage.__name__, {"text": "q", "turn_index": 0}),
        build_frame(
            1,
            UserMessage.__name__,
            {"$blob": user_blob.sha256, "bytes": user_blob.bytes},
        ),
        build_frame(
            2,
            "PromptComposed",
            {"$blob": composed_blob.sha256, "bytes": composed_blob.bytes},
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

    def counting_get(self, blob):
        fetched.append(blob.sha256)
        return real_get(self, blob)

    monkeypatch.setattr(BlobStore, "get", counting_get)

    assert record_status.next_turn_index_from_record(root) == 2
    assert fetched == [user_blob.sha256], "only the UserMessage blob is read from the store"
    assert len(redeemed) == 1


def test_the_record_scan_counts_live_messages(tmp_path: Path) -> None:
    root = tmp_path / "record"
    root.mkdir()
    turns = [(-2, CONTINUED_SLASH_SOURCE), (-1, CONTINUED_SLASH_SOURCE), (0, "user"), (2, "user")]
    frames = [
        build_frame(
            seq,
            UserMessage.__name__,
            {"text": "q", "turn_index": index, "slash_source": source},
        )
        for seq, (index, source) in enumerate(turns)
    ]
    (root / "events-000001.jsonl").write_bytes(b"".join(frames))
    assert record_status.next_turn_index_from_record(root) == 2
