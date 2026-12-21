# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Pins what a session on each shipped bundle puts before the conversation: the system part, the
head and the reminder line. After an intended change of a text, `SUBSTRATE_UPDATE_GOLDEN=1`
writes the golden files again, and their diff shows each head that changed."""

from __future__ import annotations

import os
from pathlib import Path

import pytest

from topologies.session.prompt_assembly.guidance_bundles.bundles import resolve_extends
from topologies.session.prompt_assembly.session_prompt_producer import session_prompt_sources
from topologies.session.prompt_assembly.model_prompt import head_block

GOLDEN = Path(__file__).parents[4] / "fixtures" / "heads"
SHIPPED = [
    "harness",
    "standard",
    "code_review",
    "pair_coding",
    "best_of_n_verified",
    "research_sweep",
    "standard-medium",
    "standard-low",
]


def _head(bundle: str) -> str:
    sources = session_prompt_sources(
        role="default", role_repo_root=None, bundle=bundle, parent_context=None, tools={}
    )
    fragments = []
    for source in sources.values():
        for fragment in source():
            payload = {
                "source": str(fragment.source),
                "text": fragment.text,
                "precedence": fragment.precedence,
                "provenance": fragment.provenance,
            }
            fragments.append((len(fragments), payload))
    system, head, reminder, _seqs = head_block("", fragments)
    return (
        f"=== SYSTEM ===\n{system}\n=== HEAD ===\n{head}\n=== AFTER EACH MESSAGE ===\n{reminder}\n"
    )


@pytest.mark.parametrize("bundle", SHIPPED)
def test_golden_head(bundle: str) -> None:
    path = GOLDEN / f"{bundle}.txt"
    actual = _head(bundle)
    if os.environ.get("SUBSTRATE_UPDATE_GOLDEN") == "1":
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(actual, encoding="utf-8")
    assert actual == path.read_text(encoding="utf-8")


def test_the_chain() -> None:
    assert [b.name for b in resolve_extends("standard")] == ["harness", "standard"]
    for app in SHIPPED[2:6]:
        assert [b.name for b in resolve_extends(app)] == ["harness", "standard", app]


def test_code_review_reads_harness_then_standard_then_its_own() -> None:
    head = _head("code_review")
    system, rest = head.split("=== HEAD ===")
    body, reminder = rest.split("=== AFTER EACH MESSAGE ===")
    assert system.index("Every output is writing") < system.index("Blunt. Specific.")
    assert (
        body.index("You are a working companion")
        < body.index("Work through the request.")
        < body.index("OVERRIDE any default behavior")
        < body.index("Review the diff for the role assigned.")
    )
    assert reminder.index("STYLE: Write like E. B. White") < reminder.index(
        "Flag any unsafe pattern"
    )


def test_standard_keeps_the_operators_wording_with_names_voice_and_tools_removed() -> None:
    standard = resolve_extends("standard")[-1]
    assert standard.style.startswith("# Every output is writing")
    assert standard.style.rstrip().endswith("use the `dellm` skill.")
    method = standard.methodology
    assert method.startswith("Codebase and user instructions are shown below.")
    for heading in (
        "# Acknowledge before acting",
        "# When unclear, research — don't fabricate",
        "# Assume an adversarial information space",
        "# No model attribution in git, ever",
        "# Every output is writing",
        "# Unaddressed prose",
        "# Reading files",
        "# Reverse explainer / expand / compress",
        "# Working rules",
        "# Memory",
    ):
        assert heading in method, heading
    for gone in ("Who the user is", "No forks, no subagents", "Never pkill", "No artifacts"):
        assert gone not in method, gone
    assert "Be your own skeptic — green is not proven" in method
    assert standard.per_turn.startswith("STYLE: Write like E. B. White and George Orwell.")
