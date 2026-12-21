# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Skills: guides that a model reads only when one is asked for.

A skill is `<name>/SKILL.md`, with a `name` and a `description` at its head. It is looked up in the
repository's `.substrate/skills/`, in `~/.substrate/skills/`, then in `shipped/` beside this module,
and a small model reads `<name>-small` where a layer has it. A person asks with `/<name>`, and the
`skill_fragment` Producer writes the guide into the prompt for the rest of the session; a model asks
with the `skill` tool, and reads the guide as its result.
"""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable, Mapping
from importlib.resources import files
from pathlib import Path

from msgspec import Struct

from substrate import describe_error, substrate_home
from topologies.session.model_drivers.model_class import ModelClass
from topologies.session.prompt_assembly.resource_names import check_path_component
from substrate_tools.tool import Tool, ToolContext
from topologies.session.events import PromptFragment
from topologies.session.events import SessionWarning
from topologies.session.session_vocabulary.prompt_sources import PromptSource
from topologies.session.session_vocabulary.kinds import SessionWarningKind

SKILL_PRECEDENCE = 40


class SkillArgs(Struct, frozen=True):
    name: str


TOOL_NAME_SKILL = "skill"


def _shipped_skills_dir() -> Path:
    return Path(str(files("topologies.session.prompt_assembly.model_skills").joinpath("shipped")))


def skill_layers(repo_root: Path | None) -> list[Path]:
    layers = [substrate_home() / "skills", _shipped_skills_dir()]
    if repo_root is not None:
        layers.insert(0, repo_root / ".substrate" / "skills")
    return layers


def resolve_skill(
    name: str, repo_root: Path | None, model_class: str = ""
) -> tuple[str, Path] | None:
    check_path_component("skill", name)
    names = [f"{name}-small", name] if model_class == ModelClass.SMALL else [name]
    for layer in skill_layers(repo_root):
        for candidate in names:
            path = layer / candidate / "SKILL.md"
            if path.is_file():
                return path.read_text(encoding="utf-8"), path
    return None


def _frontmatter(text: str) -> dict[str, str]:
    if not text.startswith("---"):
        return {}
    head = text.split("---", 2)[1] if text.count("---") >= 2 else ""
    out: dict[str, str] = {}
    for line in head.splitlines():
        key, sep, value = line.partition(":")
        if sep and key.strip() in ("name", "description"):
            out[key.strip()] = value.strip()
    return out


def list_skills(repo_root: Path | None) -> list[tuple[str, str]]:
    seen: dict[str, str] = {}
    for layer in reversed(skill_layers(repo_root)):
        if not layer.is_dir():
            continue
        for path in sorted(layer.glob("*/SKILL.md")):
            name = path.parent.name
            if name.endswith("-small"):
                continue
            meta = _frontmatter(path.read_text(encoding="utf-8"))
            seen[name] = meta.get("description", "")
    return sorted(seen.items())


def make_skill_tool(repo_root: Path | None, model_class: str = "") -> Tool:
    listing = "; ".join(f"{name}: {desc[:300]}" for name, desc in list_skills(repo_root))

    def _run(args: SkillArgs, ctx: ToolContext | None = None) -> str:
        found = resolve_skill(str(args.name), repo_root, model_class)
        if found is None:
            raise ValueError(f"no skill named {args.name!r}; available: {listing or 'none'}")
        return found[0]

    return Tool(
        TOOL_NAME_SKILL,
        f"skill(name) -> the full guide for a named task; load one only when the user asks for "
        f"it. Available: {listing or 'none'}",
        True,
        _run,
        schema={"type": "object", "properties": {"name": {"type": "string"}}, "required": ["name"]},
        args_type=SkillArgs,
    )


type SkillEvent = PromptFragment | SessionWarning
type SkillBody = Callable[[Mapping[str, str]], AsyncIterator[SkillEvent]]


def skill_fragment_producer_factory(
    *, session_id: str, repo_root: Path | None, model_class: str = ""
) -> Callable[[], SkillBody]:
    def skill_event(name: str) -> SkillEvent:
        try:
            found = resolve_skill(name, repo_root, model_class)
        except ValueError as error:
            return _not_loaded(session_id, describe_error(error))
        if found is None:
            return _not_loaded(session_id, f"no skill named {name!r}")
        body, path = found
        return PromptFragment(
            source=PromptSource.SKILL,
            text=body,
            precedence=SKILL_PRECEDENCE,
            provenance={"name": name, "resolved_from": str(path), "model_class": model_class},
        )

    async def _skill_fragment(asked: Mapping[str, str]) -> AsyncIterator[SkillEvent]:
        yield skill_event(str(asked["name"]))

    return lambda: _skill_fragment


def _not_loaded(session_id: str, reason: str) -> SessionWarning:
    return SessionWarning(
        session_id=session_id,
        kind=SessionWarningKind.FRAGMENT_SOURCE_FAILED,
        seed_tokens=0,
        driver_context_tokens=0,
        source_name=str(PromptSource.SKILL),
        detail=reason,
    )


__all__ = [
    "TOOL_NAME_SKILL",
    "SkillArgs",
    "list_skills",
    "make_skill_tool",
    "resolve_skill",
    "skill_fragment_producer_factory",
    "skill_layers",
]
