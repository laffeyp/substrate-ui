# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""K278, K288: guidance levels (session vocabulary § R).

A class sets the default guidance level: high for harness agents and large models, medium for
medium, low for small. Each level is a bundle, and a small model reads `dellm-small`.
"""

from __future__ import annotations

from topologies.session.prompt_assembly.guidance_bundles.guidance_level import GuidanceLevel
from topologies.session.prompt_assembly.guidance_bundles.guidance_level import guidance_bundle
from topologies.session.prompt_assembly.guidance_bundles.guidance_level import guidance_level
from topologies.session.model_drivers.model_class import HARNESS_AGENT
from topologies.session.model_drivers.model_class import LARGE
from topologies.session.model_drivers.model_class import MEDIUM
from topologies.session.model_drivers.model_class import SMALL
from topologies.session.prompt_assembly.guidance_bundles.bundles import resolve_extends
from topologies.session.prompt_assembly.session_prompt_producer import session_prompt_sources
from topologies.session.prompt_assembly.model_skills.skills import list_skills
from topologies.session.prompt_assembly.model_skills.skills import resolve_skill
from topologies.session.prompt_assembly.model_prompt import head_block
from substrate_language_models.token_count import count_tokens


def test_each_class_has_a_default_level() -> None:
    assert [guidance_level(c) for c in (HARNESS_AGENT, LARGE, MEDIUM, SMALL)] == [
        GuidanceLevel.HIGH,
        GuidanceLevel.HIGH,
        GuidanceLevel.MEDIUM,
        GuidanceLevel.LOW,
    ]
    assert [guidance_bundle(level) for level in GuidanceLevel] == [
        "harness",
        "standard-low",
        "standard-medium",
        "standard",
    ]


def _head_tokens(bundle: str, role: str = "default") -> int:
    sources = session_prompt_sources(
        role=role, role_repo_root=None, bundle=bundle, parent_context=None, tools={}
    )
    fragments = []
    for source in sources.values():
        for f in source():
            fragments.append(
                (
                    len(fragments),
                    {"source": str(f.source), "text": f.text, "precedence": f.precedence},
                )
            )
    system, head, reminder, _ = head_block("", fragments)
    return count_tokens(system) + count_tokens(head) + count_tokens(reminder)


def test_the_low_head_fits_in_800_tokens() -> None:
    tokens = _head_tokens("standard-low", role="default-small")
    assert 0 < tokens <= 800, tokens


def test_the_levels_grow_from_default_to_high() -> None:
    sizes = [_head_tokens(guidance_bundle(level)) for level in GuidanceLevel]
    assert sizes == sorted(sizes) and len(set(sizes)) == 4, sizes
    assert sizes[2] < 2_000, sizes


def test_the_old_low_name_still_loads() -> None:
    assert [b.name for b in resolve_extends("standard-small")] == ["harness", "standard-low"]


def test_a_small_model_reads_dellm_small() -> None:
    small = resolve_skill("dellm", None, SMALL)
    full = resolve_skill("dellm", None, LARGE)
    assert small is not None and small[1].parent.name == "dellm-small"
    assert full is not None and full[1].parent.name == "dellm"
    assert len(small[0]) < len(full[0]) / 3
    assert [name for name, _ in list_skills(None)] == ["dellm"]
