# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The three applications build and run to their terminal as a set, on one invocation,
deterministically."""

from __future__ import annotations

import asyncio
import subprocess
from pathlib import Path

from substrate import Runtime, read_record
from substrate.agents.deterministic_responder import DeterministicResponder
from substrate.agents.patterns.code_review import DEFAULT_ROLES

from orchestration.applications.best_of_n_verified import best_of_n_verified_topology
from orchestration.applications.fanout_review import fanout_review_topology
from orchestration.applications.research_sweep import research_sweep_topology


def _repo_with_change(root: Path) -> Path:
    repo = root / "repo"
    repo.mkdir()
    for cmd in (
        ["git", "init", "-q", str(repo)],
        ["git", "-C", str(repo), "config", "user.email", "t@t"],
        ["git", "-C", str(repo), "config", "user.name", "t"],
    ):
        subprocess.run(cmd, check=True)
    (repo / "f.py").write_text("def g(a, b):\n    return a / b\n")
    subprocess.run(["git", "-C", str(repo), "add", "-A"], check=True)
    subprocess.run(["git", "-C", str(repo), "commit", "-qm", "init"], check=True)
    (repo / "f.py").write_text("def g(a, b):\n    return a / b  # no guard\n")
    return repo


def _run(topo, root: Path):
    result = asyncio.run(Runtime(root).run(topo))
    kinds = [e["kind"] for e in read_record(root)]
    return result, kinds


def test_w1_library_mounts_end_to_end(tmp_path: Path) -> None:
    repo = _repo_with_change(tmp_path)
    fr_result, fr_kinds = _run(
        fanout_review_topology(
            repo,
            ref="HEAD",
            responders={r: DeterministicResponder(seed=i) for i, r in enumerate(DEFAULT_ROLES)},
            judge=DeterministicResponder(seed=99),
            quorum=3,
        ),
        tmp_path / "fanout",
    )
    assert fr_result.status == "finalised" and "VerdictRendered" in fr_kinds

    bon_result, bon_kinds = _run(
        best_of_n_verified_topology(
            "name a prime",
            drafter=DeterministicResponder(seed=0),
            verify=lambda response: (True, "ok"),
            n=3,
            max_rounds=2,
        ),
        tmp_path / "bon",
    )
    assert bon_result.status == "finalised" and "Solved" in bon_kinds

    rs_result, rs_kinds = _run(
        research_sweep_topology(
            "what colors?",
            [("a.md", "sky is blue"), ("b.md", "grass is green")],
            reader=DeterministicResponder(seed=0),
            critic=DeterministicResponder(seed=1),
            synthesizer=DeterministicResponder(seed=2),
        ),
        tmp_path / "sweep",
    )
    assert rs_result.status == "finalised" and "Synthesis" in rs_kinds
