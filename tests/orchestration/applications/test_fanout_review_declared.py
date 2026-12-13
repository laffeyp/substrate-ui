# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The fanout_review topology composes the code_review panel as a Fragment, and a fresh CI run
equals the committed record under the committed old-to-new qualname map."""

from __future__ import annotations

import json
from pathlib import Path

from application_ci_topologies import fanout_review_ci, record_path
from substrate import Runtime, all_divergences, read_record

_GOLDEN = Path(__file__).parent / "golden"


def _name_map() -> dict[str, str]:
    return json.loads((_GOLDEN / "name_map_fanout_review.json").read_text())


async def test_fanout_review_declaration_equals_committed_record(tmp_path: Path) -> None:
    committed = record_path("fanout_review")
    new_root = tmp_path / "fanout_review"
    await Runtime(new_root).run(fanout_review_ci())

    kinds = {
        e["payload"]["producer"]["kind"]
        for e in read_record(str(new_root))
        if e["kind"] == "substrate.ProducerStarted"
    }
    assert "subject" in kinds and "reviewer-security" in kinds

    diffs = all_divergences(str(committed), str(new_root), _name_map())
    assert diffs == [], f"fanout_review: {diffs}"
