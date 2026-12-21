# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""K287: every shipped guidance text is generic.

The default guidance began as a copy of one operator's Claude Code setup (K275). Shipped texts now
name no model, vendor or person, speak about "the user", never as "I", and name no tool: a harness
model's tools are its own and Substrate's arrive over MCP under other names, so a level says what
to do and the session's tool list says with what.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

SESSION = Path(__file__).resolve().parents[4] / "topologies" / "session"
BUNDLE_TEXTS = sorted((SESSION / "prompt_assembly" / "guidance_bundles" / "shipped").glob("*/*.md"))
SKILL_TEXTS = sorted((SESSION / "prompt_assembly" / "model_skills" / "shipped").glob("*/SKILL.md"))
ROLE_TEXTS = sorted((SESSION / "prompt_assembly" / "role_prompts").glob("*.md"))
TEXTS = sorted([*BUNDLE_TEXTS, *SKILL_TEXTS, *ROLE_TEXTS])
_NAMED = re.compile(r"\b(Claude|Anthropic|OpenAI|Codex|Cursor|Gemini)\b")
_FIRST_PERSON = re.compile(r"(?<![\w`])(I|I'd|I'm|me|my)(?![\w`])")
_QUOTED = re.compile(r'"[^"]*"')


@pytest.mark.parametrize(
    ("folder", "found", "floor"),
    [("bundles", BUNDLE_TEXTS, 12), ("skills", SKILL_TEXTS, 2), ("role prompts", ROLE_TEXTS, 6)],
)
def test_each_folder_has_texts(folder: str, found: list[Path], floor: int) -> None:
    assert len(found) >= floor, (folder, found)


@pytest.mark.parametrize("path", TEXTS, ids=lambda p: f"{p.parent.name}/{p.name}")
def test_a_text_names_no_model_vendor_or_person(path: Path) -> None:
    text = path.read_text(encoding="utf-8")
    assert not _NAMED.findall(text), _NAMED.findall(text)


@pytest.mark.parametrize("path", TEXTS, ids=lambda p: f"{p.parent.name}/{p.name}")
def test_a_text_does_not_speak_as_the_operator(path: Path) -> None:
    text = _QUOTED.sub("", path.read_text(encoding="utf-8"))
    hits = [m.group(0) for m in _FIRST_PERSON.finditer(text)]
    assert not hits, hits


GUIDANCE = sorted(
    [*BUNDLE_TEXTS, *SKILL_TEXTS]
    + [
        SESSION / "prompt_assembly" / "role_prompts" / "default.md",
        SESSION / "prompt_assembly" / "role_prompts" / "default-small.md",
    ]
)
_TOOL = re.compile(
    r"\b(read_file|write_file|edit_file|web_fetch|list_dir|delegate|bash_output)\b|skill\("
)


@pytest.mark.parametrize("path", GUIDANCE, ids=lambda p: f"{p.parent.name}/{p.name}")
def test_a_guidance_text_names_no_tool(path: Path) -> None:
    text = path.read_text(encoding="utf-8")
    assert not _TOOL.findall(text), _TOOL.findall(text)
