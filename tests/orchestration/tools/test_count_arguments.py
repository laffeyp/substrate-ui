# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A count argument a model supplies (`limit`) is validated, never silently honored."""

import json
from pathlib import Path

import pytest
from msgspec import Struct

from topologies.session.session_tools.listings import LIST_RECORDS_SCHEMA
from topologies.session.session_tools.listings import make_list_records
from substrate import Initial, Producer, Runtime, Topology, quiescence, read_record
from substrate.testing_support.tool_arguments import run_decoded
from substrate_tools.record_tools import INSPECT_RECORD_SCHEMA, make_inspect_record


def _seed(root: Path, n: int) -> None:
    for i in range(n):
        d = root / f"s_{i:04d}"
        d.mkdir(parents=True)
        (d / "manifest.json").write_text(
            json.dumps({"session_id": d.name, "created_at": 1000.0 + i})
        )


def test_list_records_rejects_limit_zero_and_honors_a_valid_limit(tmp_path: Path) -> None:
    _seed(tmp_path, 3)
    tool = make_list_records(tmp_path)
    with pytest.raises(ValueError, match="limit must be >= 1"):
        run_decoded(tool, [{"limit": 0}])
    assert run_decoded(tool, [{"limit": 2}])["count"] == 2
    assert run_decoded(tool, [{}])["count"] == 3


def test_schemas_declare_the_minimum() -> None:
    assert LIST_RECORDS_SCHEMA["properties"]["limit"]["minimum"] == 1
    assert INSPECT_RECORD_SCHEMA["properties"]["limit"]["minimum"] == 1


class Tick(Struct, frozen=True):
    n: int


async def _ticks(_input):
    for i in range(5):
        yield Tick(n=i)


_ticker = Producer(_ticks, (Tick,))
_topo = Topology(
    producers=(_ticker,), initial=(Initial(_ticker, input=None),), termination=quiescence()
)


@pytest.mark.asyncio
async def test_inspect_record_pages_by_limit(tmp_path: Path) -> None:
    root = tmp_path / "run"
    await Runtime(root).run(_topo)
    tool = make_inspect_record(driver_context_tokens=1_000_000)
    page = run_decoded(
        tool, [{"record": str(root), "format": "events", "filter": {"kinds": ["Tick"]}, "limit": 2}]
    )
    assert [e["payload"]["n"] for e in page["events"]] == [0, 1]
    assert page["has_more"] is True
    nxt = run_decoded(tool, [{"continue_from": page["cursor"], "format": "events", "limit": 2}])
    assert [e["payload"]["n"] for e in nxt["events"]] == [2, 3]


@pytest.mark.asyncio
async def test_run_name_is_recorded_and_list_records_filters_on_it(tmp_path: Path) -> None:
    sessions = tmp_path / "sessions"
    for sid, name in (("s_a", "game_of_life"), ("s_b", None)):
        root = sessions / sid / "record"
        await Runtime(root).run(_topo, name=name)
    assert next(iter(read_record(sessions / "s_a" / "record")))["payload"]["name"] == "game_of_life"
    assert "name" not in next(iter(read_record(sessions / "s_b" / "record")))["payload"]
    out = run_decoded(make_list_records(sessions), [{"topology": "game_of_life"}])
    assert [r["session_id"] for r in out["records"]] == ["s_a"]
