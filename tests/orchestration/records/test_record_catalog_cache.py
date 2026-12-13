# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The record catalog reads a record again only when one of its segments changed."""

from __future__ import annotations

import asyncio
import os
from pathlib import Path

import pytest
from msgspec import Struct

from orchestration import state_folders
from orchestration.records import catalog as record_catalog
from orchestration.records.catalog import RecordCatalog
from substrate import Initial, Producer, Runtime, Topology, threshold_count


def test_the_records_index_rereads_only_a_changed_record(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    class Tick(Struct, frozen=True):
        n: int

    async def _tick(_inp: object):  # type: ignore[no-untyped-def]
        yield Tick(n=1)

    tick = Producer(_tick, (Tick,), deterministic=True)
    topo = Topology(
        producers=(tick,),
        initial=(Initial(tick, {}),),
        termination=threshold_count("Tick", 1),
    )

    runs = tmp_path / "runs"
    for name in ("one", "two"):
        asyncio.run(Runtime(runs / f"{name}.record").run(topo))
    monkeypatch.setattr(state_folders, "runs_dir", lambda: runs)
    catalog = RecordCatalog(lambda: [], lambda name: tmp_path / "no_demonstration" / name)

    reads: list[str] = []
    real_read = record_catalog.read_record

    def counting(path, *a, **k):  # type: ignore[no-untyped-def]
        reads.append(Path(path).stem)
        return real_read(path, *a, **k)

    monkeypatch.setattr(record_catalog, "read_record", counting)
    first = catalog.records_index()
    assert sorted(reads) == ["one", "two"]
    reads.clear()
    assert catalog.records_index() == first
    assert reads == [], "an unchanged record was re-read"

    seg = sorted((runs / "two.record").glob("events-*.jsonl"))[-1]
    with seg.open("ab") as f:
        f.write(b"")
    stat_result = seg.stat()
    os.utime(seg, ns=(stat_result.st_atime_ns, stat_result.st_mtime_ns + 1_000_000))
    catalog.records_index()
    assert reads == ["two"]
