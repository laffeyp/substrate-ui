# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The session-open prompt sources (K263): each source's fragments and its precedence.

`role` (precedence 0), `bundle_style` (3) and `bundle_methodology` (5), each one fragment per
non-empty link of the bundle's `extends` chain, ancestor first (session vocabulary § P.2), the
Length, Tone and Handoff controls (3), `baseline` (4), `memory` (8), `per_turn` (10), `tools_suite`
(20, the tool list) and `parent_context` (30, a slice of the parent's record).
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

from topologies.session.prompt_assembly.guidance_bundles.bundles import Bundle
from topologies.session.prompt_assembly.guidance_bundles.bundles import resolve_extends
from substrate_tools.tool import Tool
from substrate_tools.tool_arguments import describe_suite
from topologies.session.events import PromptFragment
from topologies.session.session_records.context_slice import extract_context_slice
from topologies.session.session_records.context_slice import parse_slice_request
from topologies.session.prompt_assembly.baseline import render_baseline
from topologies.session.prompt_assembly.roles import resolve_role_prompt_with_source
from topologies.session.session_vocabulary.controls import HANDOFF_DEFAULT
from topologies.session.session_vocabulary.controls import HANDOFF_TEXTS
from topologies.session.session_vocabulary.controls import TONE_TEXTS
from topologies.session.session_vocabulary.controls import LENGTH_TEXTS
from topologies.session.session_vocabulary.controls import Control
from topologies.session.session_vocabulary.controls import HandoffPosition
from topologies.session.session_vocabulary.controls import LengthPosition
from topologies.session.session_vocabulary.controls import TonePosition
from topologies.session.session_vocabulary.prompt_sources import PromptSource

ROLE_PRECEDENCE = 0
STYLE_PRECEDENCE = 3
CONTROL_PRECEDENCE = 3
BASELINE_PRECEDENCE = 4
MEMORY_PRECEDENCE = 8
MEMORY_INDEX_MAX_LINES = 200
MEMORY_INDEX_MAX_BYTES = 25 * 1024
PER_TURN_PRECEDENCE = 10
METHODOLOGY_PRECEDENCE = 5
TOOLS_SUITE_PRECEDENCE = 20
PARENT_CONTEXT_PRECEDENCE = 30
PARENT_CONTEXT_CAP_BYTES = 64 * 1024


def role_fragments(role: str, repo_root: Path | None) -> list[PromptFragment]:
    text, source_path = resolve_role_prompt_with_source(role, repo_root=repo_root)
    if not text:
        return []
    return [
        PromptFragment(
            source=PromptSource.ROLE,
            text=text,
            precedence=ROLE_PRECEDENCE,
            provenance={"role_name": role, "resolved_from": str(source_path)},
        )
    ]


def resolve_chain(bundle_name: str) -> list[Bundle]:
    return resolve_extends(bundle_name)


def bundle_methodology_fragments(bundle: str) -> list[PromptFragment]:
    chain = resolve_chain(bundle)
    out: list[PromptFragment] = []
    for position, entry in enumerate(chain):
        if not entry.methodology:
            continue
        out.append(
            PromptFragment(
                source=PromptSource.BUNDLE_METHODOLOGY,
                text=entry.methodology,
                precedence=METHODOLOGY_PRECEDENCE,
                provenance={"bundle_name": entry.name, "chain_position": position},
            )
        )
    return out


def bundle_style_fragments(bundle: str) -> list[PromptFragment]:
    return [
        PromptFragment(
            source=PromptSource.BUNDLE_STYLE,
            text=entry.style,
            precedence=STYLE_PRECEDENCE,
            provenance={"bundle_name": entry.name, "chain_position": position},
        )
        for position, entry in enumerate(resolve_chain(bundle))
        if entry.style
    ]


def control_fragments(
    length: str, tone: str, handoff: str = HANDOFF_DEFAULT
) -> list[PromptFragment]:
    pairs = (
        (Control.LENGTH, LENGTH_TEXTS.get(LengthPosition(length))),
        (Control.TONE, TONE_TEXTS.get(TonePosition(tone))),
        (Control.HANDOFF, HANDOFF_TEXTS.get(HandoffPosition(handoff))),
    )
    positions = {Control.LENGTH: length, Control.TONE: tone, Control.HANDOFF: handoff}
    return [
        PromptFragment(
            source=PromptSource.CONTROL,
            text=text,
            precedence=CONTROL_PRECEDENCE,
            provenance={"control": str(control), "position": positions[control]},
        )
        for control, text in pairs
        if text
    ]


def resolve_per_turn(per_turn: str, bundle: str | None) -> tuple[str, dict[str, Any]]:
    if per_turn:
        return per_turn, {"from": "manifest"}
    if bundle is None:
        return "", {}
    chain = [entry for entry in resolve_chain(bundle) if entry.per_turn]
    text = "\n\n".join(entry.per_turn for entry in chain)
    return text, {"from": "bundle", "bundles": [entry.name for entry in chain]}


def per_turn_fragments(per_turn: str, bundle: str | None) -> list[PromptFragment]:
    text, provenance = resolve_per_turn(per_turn, bundle)
    if not text:
        return []
    return [
        PromptFragment(
            source=PromptSource.PER_TURN,
            text=text,
            precedence=PER_TURN_PRECEDENCE,
            provenance=provenance,
        )
    ]


def memory_dirs(repo_root: Path | None) -> list[tuple[str, Path]]:
    from substrate import substrate_home

    dirs = [("operator", substrate_home() / "memory")]
    if repo_root is not None:
        dirs.append(("repo", repo_root / ".substrate" / "memory"))
    return dirs


def memory_fragments(repo_root: Path | None) -> list[PromptFragment]:
    out: list[PromptFragment] = []
    for scope, directory in memory_dirs(repo_root):
        index = directory / "MEMORY.md"
        if not index.is_file():
            continue
        lines = index.read_text(encoding="utf-8", errors="replace").splitlines()
        kept: list[str] = []
        size = 0
        for line in lines[:MEMORY_INDEX_MAX_LINES]:
            size += len(line.encode("utf-8")) + 1
            if size > MEMORY_INDEX_MAX_BYTES:
                break
            kept.append(line)
        truncated = len(kept) < len(lines)
        label = "the user's memory" if scope == "operator" else "the project's memory"
        text = (
            f"Contents of {index} (the index of {label}; its notes sit beside it):\n\n"
            + "\n".join(kept)
        )
        out.append(
            PromptFragment(
                source=PromptSource.MEMORY,
                text=text,
                precedence=MEMORY_PRECEDENCE,
                provenance={"path": str(index), "lines": len(kept), "truncated": truncated},
            )
        )
    return out


def baseline_fragments(baseline: dict[str, Any]) -> list[PromptFragment]:
    if not baseline:
        return []
    return [
        PromptFragment(
            source=PromptSource.BASELINE,
            text=render_baseline(baseline),
            precedence=BASELINE_PRECEDENCE,
            provenance={"keys": sorted(baseline)},
        )
    ]


def parent_context_fragments(parent_context: dict[str, Any]) -> list[PromptFragment]:
    raw_root = parent_context.get("parent_record_root")
    if raw_root is None:
        return []
    record_root = Path(raw_root)
    seq_range, kinds = parse_slice_request(parent_context)
    cap_bytes = int(parent_context.get("cap_bytes", PARENT_CONTEXT_CAP_BYTES))
    text, elided_count, elided_bytes, single_oversize = extract_context_slice(
        record_root, seq_range, kinds, cap_bytes=cap_bytes
    )
    if not text:
        return []
    return [
        PromptFragment(
            source=PromptSource.PARENT_CONTEXT,
            text=text,
            precedence=PARENT_CONTEXT_PRECEDENCE,
            provenance={
                "parent_record_root": str(record_root),
                "parent_seq_range": [seq_range[0], seq_range[1]],
                "kinds": list(kinds),
                "elided_count": elided_count,
                "elided_bytes": elided_bytes,
                "single_oversize": single_oversize,
            },
        )
    ]


def tools_suite_fragments(tools: dict[str, Tool]) -> list[PromptFragment]:
    if not tools:
        return []
    return [
        PromptFragment(
            source=PromptSource.TOOLS_SUITE,
            text=describe_suite(tools),
            precedence=TOOLS_SUITE_PRECEDENCE,
            provenance={"tool_names": sorted(tools)},
        )
    ]


__all__ = [
    "baseline_fragments",
    "bundle_methodology_fragments",
    "bundle_style_fragments",
    "control_fragments",
    "memory_dirs",
    "memory_fragments",
    "parent_context_fragments",
    "per_turn_fragments",
    "resolve_chain",
    "resolve_per_turn",
    "role_fragments",
    "tools_suite_fragments",
]
