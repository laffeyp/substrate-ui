# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The research_sweep critic fires once, at the nth finding, with the findings gathered."""

from __future__ import annotations

from pathlib import Path

from application_ci_topologies import research_sweep_ci
from substrate import Runtime, read_record


async def test_research_sweep_critic_fires_once_at_the_nth_finding(tmp_path: Path) -> None:
    await Runtime(tmp_path / "run").run(research_sweep_ci())
    events = list(read_record(tmp_path / "run"))
    findings = [e for e in events if e["kind"] == "Finding"]
    fired = [
        e
        for e in events
        if e["kind"] == "substrate.TriggerFired" and e["payload"]["trigger_id"] == "critique"
    ]
    assert len(findings) >= 2 and len(fired) == 1
    assert findings[-1]["seq"] < fired[0]["seq"]
    assert fired[0]["payload"]["resolved_input"] == {"findings": [e["payload"] for e in findings]}
