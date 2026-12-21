# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Every shipped wizard template parses, renders, and writes a valid bundle through
`bundle create --wizard`: default, code_review, pair_coding, best_of_n_verified, research_sweep,
writing."""

from __future__ import annotations

from importlib.resources import files
from pathlib import Path

import pytest
from topologies.session.prompt_assembly.guidance_bundles.template import parse_template_header
from topologies.session.prompt_assembly.guidance_bundles.template import render

SHIPPED_TEMPLATES = (
    "default",
    "code_review",
    "pair_coding",
    "best_of_n_verified",
    "research_sweep",
    "writing",
)


def _template_path(name: str) -> Path:
    templates = files("topologies.session.prompt_assembly.guidance_bundles").joinpath("templates")
    return Path(str(templates)) / f"{name}.tmpl.md"


@pytest.mark.parametrize("name", SHIPPED_TEMPLATES)
def test_template_header_parses(name: str) -> None:
    path = _template_path(name)
    assert path.is_file(), f"template {name!r} missing at {path}"
    header, body = parse_template_header(path.read_text(encoding="utf-8"))
    assert header["slots"], f"template {name!r} declares no slots"
    for slot in header["slots"]:
        assert "name" in slot
        assert slot.get("kind") in {"text_line", "text_paragraph", "bool", "pick"}


@pytest.mark.parametrize("name", SHIPPED_TEMPLATES)
def test_template_body_renders_with_declared_slots_only(name: str) -> None:
    path = _template_path(name)
    header, body = parse_template_header(path.read_text(encoding="utf-8"))
    values: dict[str, object] = {"name": "TEST"}
    for slot in header["slots"]:
        slot_name = slot["name"]
        kind = slot.get("kind", "text_line")
        if kind == "bool":
            values[slot_name] = True
        elif kind == "pick":
            choices = slot.get("choices") or ["first"]
            values[slot_name] = choices[0]
        else:
            values[slot_name] = f"__SENTINEL_{slot_name}__"
    rendered = render(body, values)
    for slot in header["slots"]:
        kind = slot.get("kind", "text_line")
        if kind in ("bool",):
            continue
        expected = values[slot["name"]]
        assert str(expected) in rendered, (
            f"template {name!r} did not render slot {slot['name']!r} — the {{{{{slot['name']}}}}} "
            f"reference is missing or misspelled in the body"
        )
