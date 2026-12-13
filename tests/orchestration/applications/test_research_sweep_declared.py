# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The research_sweep topology is a frozen Topology authored from the declaration primitives."""

from __future__ import annotations

import pytest
from application_ci_topologies import research_sweep_ci
from substrate import Topology
from substrate.agents.deterministic_responder import DeterministicResponder

from orchestration.applications.research_sweep import research_sweep_topology


def test_research_sweep_is_a_topology_built_from_primitives() -> None:
    topo = research_sweep_ci()
    assert isinstance(topo, Topology)
    assert len(topo.initial) == 1 and topo.initial[0].producer.kind == "seeder"
    assert [p.kind for p in topo.producers] == ["seeder", "reader", "critic", "synthesizer"]
    assert [t.id for t in topo.triggers] == ["read", "critique", "synthesize"]
    assert [v.wire_name for v in topo.views] == ["findings"]


def test_empty_document_set_still_refused_at_build() -> None:
    with pytest.raises(ValueError, match="empty"):
        research_sweep_topology(
            "q",
            [],
            reader=DeterministicResponder(seed=0),
            critic=DeterministicResponder(seed=1),
            synthesizer=DeterministicResponder(seed=2),
        )
