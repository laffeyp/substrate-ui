# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The best_of_n_verified topology composes `best_of_n_fragment`, and a fresh CI run equals the
committed record under the committed old-to-new qualname map."""

from __future__ import annotations

import json
from pathlib import Path

from application_ci_topologies import best_of_n_verified_ci, record_path
from substrate import Runtime, Topology, all_divergences, read_record

_GOLDEN = Path(__file__).parent / "golden"


def _name_map() -> dict[str, str]:
    return json.loads((_GOLDEN / "name_map_best_of_n_verified.json").read_text())


def test_best_of_n_verified_is_a_topology_composing_the_fragment() -> None:
    topo = best_of_n_verified_ci()
    assert isinstance(topo, Topology)
    assert len(topo.initial) == 1 and topo.initial[0].producer.kind == "seeder"


async def test_declaration_equals_committed_record_under_name_map(tmp_path: Path) -> None:
    committed = record_path("best_of_n_verified")
    new_root = tmp_path / "best_of_n_verified"
    await Runtime(new_root).run(best_of_n_verified_ci())

    kinds = {
        e["payload"]["producer"]["kind"]
        for e in read_record(str(new_root))
        if e["kind"] == "substrate.ProducerStarted"
    }
    assert {"seeder", "drafter", "validator", "judge"} <= kinds

    diffs = all_divergences(str(committed), str(new_root), _name_map())
    assert diffs == [], f"best_of_n_verified: {diffs}"
