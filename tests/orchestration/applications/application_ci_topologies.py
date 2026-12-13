# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The CI-mode factories of the three application topologies, with their committed records."""

from __future__ import annotations

import subprocess
from collections.abc import Callable
from pathlib import Path

from substrate import Topology, substrate_home
from substrate.agents.deterministic_responder import DeterministicResponder
from substrate.agents.patterns.code_review import DEFAULT_ROLES

from orchestration.applications.best_of_n_verified import best_of_n_verified_topology
from orchestration.applications.fanout_review import fanout_review_topology
from orchestration.applications.research_sweep import research_sweep_topology

RECORDS = Path(__file__).resolve().parent / "records"


def record_path(name: str) -> Path:
    return RECORDS / name / "ci_mode.record"


def fanout_review_ci() -> Topology:
    fixture = substrate_home() / "ci-fixtures" / "fanout_review_repo"
    if not (fixture / ".git").is_dir():
        fixture.mkdir(parents=True, exist_ok=True)
        subprocess.run(["git", "init", "-q", str(fixture)], check=True)
        subprocess.run(
            ["git", "-C", str(fixture), "config", "user.email", "ci@substrate"], check=True
        )
        subprocess.run(["git", "-C", str(fixture), "config", "user.name", "ci"], check=True)
        (fixture / "app.py").write_text("def f(x):\n    return x\n", encoding="utf-8")
        subprocess.run(["git", "-C", str(fixture), "add", "app.py"], check=True)
        subprocess.run(["git", "-C", str(fixture), "commit", "-qm", "initial"], check=True)
        (fixture / "app.py").write_text("def f(x):\n    return x / 0\n", encoding="utf-8")
        subprocess.run(["git", "-C", str(fixture), "add", "app.py"], check=True)
        subprocess.run(["git", "-C", str(fixture), "commit", "-qm", "divide-by-zero"], check=True)
    return fanout_review_topology(
        repo=str(fixture),
        ref="HEAD~1",
        responders={role: DeterministicResponder(seed=i) for i, role in enumerate(DEFAULT_ROLES)},
        judge=DeterministicResponder(seed=99),
        quorum=3,
    )


def has_answer_six(response: str) -> tuple[bool, str]:
    if "6" in response:
        return True, "found 6"
    return False, "did not find 6"


def best_of_n_verified_ci() -> Topology:
    return best_of_n_verified_topology(
        task="double 3 to produce 6",
        drafter=DeterministicResponder(seed=11),
        verify=has_answer_six,
        n=2,
        max_rounds=1,
        deterministic=True,
    )


def research_sweep_ci() -> Topology:
    documents = [
        ("doc_a", "The answer to 40 plus 2 is 42, per the arithmetic table."),
        ("doc_b", "42 is the sum of 40 and 2."),
        ("doc_c", "See doc_a for the sum of 40 and 2."),
    ]
    return research_sweep_topology(
        question="what is 40 plus 2?",
        documents=documents,
        reader=DeterministicResponder(seed=21),
        critic=DeterministicResponder(seed=22),
        synthesizer=DeterministicResponder(seed=23),
        deterministic=True,
    )


APPLICATION_CI_TOPOLOGIES: dict[str, Callable[[], Topology]] = {
    "fanout_review": fanout_review_ci,
    "best_of_n_verified": best_of_n_verified_ci,
    "research_sweep": research_sweep_ci,
}
