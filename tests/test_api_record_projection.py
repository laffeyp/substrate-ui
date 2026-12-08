# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Sprint 649: `/api/records/<name>/<projection>` redeems blobs only for the projections that read
payload contents.

Two records the test writes, each holding an application event over the blob threshold (64 KiB), so
its frame on disk is a `{"$blob", "bytes"}` stub. For every projection the served answer must equal
the answer computed from a resolved read of the record, which is what the route answered before the
change. Opens of the blob store are counted at `os.open` on a path under `blobs/sha256/`, the call
the kernel's blob store makes to read a blob: `run_graph`, `topology_graph` and `summary` open none;
each projection that reads payloads opens at least one (which also shows the counter sees an open).
"""

from __future__ import annotations

import asyncio
import json
import os
import shutil
from collections.abc import Iterator
from pathlib import Path
from typing import Any
from urllib.request import urlopen

import pytest
from _serving import serving  # noqa: E402
from msgspec import Struct
from substrate_boundary import (  # noqa: E402
    Initial,
    Producer,
    Runtime,
    Topology,
    api,
    pause_await_input,
    quiescence,
)

import server  # noqa: E402  the module under test
from daemon import paths
from daemon.record_io import to_builtins
from daemon.runs import records

BIG = "x" * 100_000  # over BLOB_THRESHOLD_BYTES (64 KiB) once framed


class Big(Struct, frozen=True):
    text: str


class Note(Struct, frozen=True):
    n: int


async def _writer(_inp: Any) -> Any:
    yield Big(text=BIG)
    yield Note(n=1)


async def _small(_inp: Any) -> Any:
    yield Note(n=2)


_WRITER: Producer[Any, Any] = Producer(_writer, (Big, Note))
_SMALL: Producer[Any, Any] = Producer(_small, (Note,))

_BLOB_FINISHED = Topology(
    producers=(_WRITER, _SMALL),
    initial=(Initial(_WRITER, None), Initial(_SMALL, None)),
    baseline={"seed": 649},
    termination=quiescence(),
)
_BLOB_PAUSED = Topology(
    producers=(_WRITER,),
    initial=(Initial(_WRITER, None),),
    termination=pause_await_input(
        when=lambda ctx: ctx.counts("Note") >= 1, resume_condition="HumanApproval"
    ),
)

# projection route -> whether its answer reads application payload contents
PROJECTIONS = {
    "run_graph": False,
    "topology_graph": False,
    "summary": False,
    "events": True,
    "narrate": True,
    "narrate_full": True,
    "io": True,
}


@pytest.fixture
def record_roots() -> Iterator[dict[str, Path]]:
    """Two records in the runs folder, written by running their topologies; removed after."""
    runs = paths.runs_dir()
    out: dict[str, Path] = {}
    for name, topo, persistent in (
        ("proj649_finished", _BLOB_FINISHED, False),
        ("proj649_paused", _BLOB_PAUSED, True),
    ):
        root = runs / f"{name}.record"
        if root.exists():
            shutil.rmtree(root)
        root.parent.mkdir(parents=True, exist_ok=True)
        asyncio.run(Runtime(root, persistent=persistent).run(topo))
        for lock in root.rglob(".lock"):
            lock.unlink()
        out[name] = root
    try:
        yield out
    finally:
        for root in out.values():
            shutil.rmtree(root, ignore_errors=True)


def _get(base: str, path: str) -> object:
    with urlopen(base + path, timeout=30) as r:
        return json.load(r)


def _wire(obj: object) -> object:
    """What the route sends: the object through JSON and back."""
    return json.loads(json.dumps(obj))


def _old_answer(root: Path, name: str, route: str) -> object:
    """The answer the route gave before the change: the projection over a resolved read."""
    events = list(api.read_record(root, resolve_blobs=True))
    out = records._PROJECTIONS[route](events)
    if route == "run_graph" and isinstance(out, dict):
        out["live"] = False  # nothing in this test is being written
    return _wire(out)


def _old_whole(root: Path, name: str) -> object:
    events = list(api.read_record(root, resolve_blobs=True))
    manifest = next(
        (
            (e.get("payload") or {}).get("topology")
            for e in events
            if e.get("kind") == api.RUN_STARTED
        ),
        None,
    )
    return _wire(
        {
            "name": name,
            "status": api.run_graph(events).status,
            "events": events,
            "manifest": manifest,
        }
    )


class _BlobOpens:
    """Counts `os.open` calls on a path under a record's `blobs/sha256/`."""

    def __init__(self, monkeypatch: pytest.MonkeyPatch) -> None:
        self.paths: list[str] = []
        real = os.open

        def counting(path: Any, *args: Any, **kwargs: Any) -> int:
            if "/blobs/sha256/" in os.fspath(path):
                self.paths.append(os.fspath(path))
            return real(path, *args, **kwargs)

        monkeypatch.setattr(os, "open", counting)

    def take(self) -> int:
        n = len(self.paths)
        self.paths.clear()
        return n


def test_fixture_records_hold_a_blob_stub(record_roots: dict[str, Path]) -> None:
    """The records are written as designed: the large event is a stub on disk."""
    for root in record_roots.values():
        raw = [e for e in api.read_record(root) if e.get("kind") == "Big"]
        assert len(raw) == 1
        assert set(raw[0]["payload"]) == {"$blob", "bytes"}


@pytest.mark.parametrize("name", ["proj649_finished", "proj649_paused"])
@pytest.mark.parametrize("route", list(PROJECTIONS))
def test_projection_equals_resolved_read_and_opens_blobs_only_when_it_reads_payloads(
    app: server.App,
    record_roots: dict[str, Path],
    monkeypatch: pytest.MonkeyPatch,
    name: str,
    route: str,
) -> None:
    opens = _BlobOpens(monkeypatch)
    with serving(app) as base:
        served = _get(base, f"/api/records/{name}/{route}")
    served_opens = opens.take()  # before the oracle below reads the blobs itself
    assert served == _old_answer(record_roots[name], name, route)
    if PROJECTIONS[route]:
        assert served_opens >= 1
    else:
        assert served_opens == 0


@pytest.mark.parametrize("name", ["proj649_finished", "proj649_paused"])
def test_whole_run_and_explain_equal_resolved_read_and_open_blobs(
    app: server.App,
    record_roots: dict[str, Path],
    monkeypatch: pytest.MonkeyPatch,
    name: str,
) -> None:
    opens = _BlobOpens(monkeypatch)
    root = record_roots[name]
    with serving(app) as base:
        whole = _get(base, f"/api/records/{name}")
        assert opens.take() >= 1
        assert whole == _old_whole(root, name)
        events = list(api.read_record(root, resolve_blobs=True))
        instances = api.run_graph(events).instances
        assert instances
        for inst in instances:
            producer = inst.instance
            opens.take()
            served = _get(base, f"/api/records/{name}/explain/{producer}")
            assert opens.take() >= 1
            expected = _wire(
                {
                    "explanation": to_builtins(api.explain_producer(events, producer)),
                    "ancestry": [to_builtins(e) for e in api.trace_ancestry(events, producer)],
                }
            )
            assert served == expected
