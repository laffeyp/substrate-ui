# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `session_prompt` producer (K263): which prompt sources run, in one step.

It runs once at session open and emits, in order:

1. `SessionWarning(kind=seed_alone_exceeds)` when the seed and `per_turn` alone pass the driver's
   headroom;
2. one or more `PromptFragment` per source the session names, built by `prompts/fragments.py`;
3. the events of a continued conversation, built by `prompts/continued_session.py`.

Before K263 each source was its own producer, so a failure stopped that source alone. Here each
source builds its fragments in full before any is yielded; a source that raises yields none, and
the producer records `SessionWarning(kind=fragment_source_failed, source_name=<source>,
detail=<the error>)` and goes on. The tool seam treats a tool's error the same way.
"""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable
from pathlib import Path
from typing import Any

from substrate import describe_error
from substrate_tools.tool import Tool
from topologies.session.prompt_assembly.continued_session import continued_session_events
from topologies.session.prompt_assembly.fragments import baseline_fragments
from topologies.session.prompt_assembly.fragments import bundle_methodology_fragments
from topologies.session.prompt_assembly.fragments import bundle_style_fragments
from topologies.session.prompt_assembly.fragments import control_fragments
from topologies.session.prompt_assembly.fragments import memory_fragments
from topologies.session.prompt_assembly.fragments import parent_context_fragments
from topologies.session.prompt_assembly.fragments import per_turn_fragments
from topologies.session.prompt_assembly.fragments import role_fragments
from topologies.session.prompt_assembly.fragments import tools_suite_fragments
from topologies.session.session_vocabulary.controls import HANDOFF_DEFAULT
from topologies.session.session_vocabulary.controls import LENGTH_DEFAULT
from topologies.session.session_vocabulary.controls import TONE_DEFAULT
from topologies.session.events import PromptFragment
from topologies.session.events import SessionChanged
from topologies.session.events import SessionWarning
from topologies.session.session_vocabulary.kinds import SessionWarningKind
from topologies.session.session_vocabulary.prompt_sources import PromptSource

Source = Callable[[], list[PromptFragment]]


def session_prompt_sources(
    *,
    role: str | None,
    role_repo_root: Path | None,
    bundle: str | None,
    parent_context: dict[str, Any] | None,
    tools: dict[str, Tool],
    baseline: dict[str, Any] | None = None,
    per_turn: str = "",
    memory: bool = False,
    length: str | None = None,
    tone: str | None = None,
    handoff: str | None = None,
) -> dict[PromptSource, Source]:
    sources: dict[PromptSource, Source] = {}
    if per_turn or bundle is not None:
        sources[PromptSource.PER_TURN] = lambda: per_turn_fragments(per_turn, bundle)
    if role is not None:
        sources[PromptSource.ROLE] = lambda: role_fragments(role, role_repo_root)
    if bundle is not None:
        sources[PromptSource.BUNDLE_METHODOLOGY] = lambda: bundle_methodology_fragments(bundle)
        sources[PromptSource.BUNDLE_STYLE] = lambda: bundle_style_fragments(bundle)
    if length is not None or tone is not None or handoff is not None:
        sources[PromptSource.CONTROL] = lambda: control_fragments(
            length or LENGTH_DEFAULT, tone or TONE_DEFAULT, handoff or HANDOFF_DEFAULT
        )
    if baseline:
        sources[PromptSource.BASELINE] = lambda: baseline_fragments(baseline)
    if memory:
        sources[PromptSource.MEMORY] = lambda: memory_fragments(role_repo_root)
    if parent_context is not None:
        sources[PromptSource.PARENT_CONTEXT] = lambda: parent_context_fragments(parent_context)
    if tools:
        sources[PromptSource.TOOLS_SUITE] = lambda: tools_suite_fragments(tools)
    return sources


def session_prompt_producer_factory(
    *,
    session_id: str,
    sources: dict[PromptSource, Source],
    seed_warning: SessionWarning | None,
    continued_session: dict[str, Any] | None = None,
) -> Callable[[], Any]:

    async def _session_prompt(
        inp: Any,
    ) -> AsyncIterator[Any]:
        change_run = hasattr(inp, "get") and inp.get("changes") is not None
        changes = list(inp.get("changes") or ()) if change_run else []
        only = set(inp.get("only") or ()) if change_run else set()
        generation = inp.get("generation") if hasattr(inp, "get") else None
        for change in changes:
            yield SessionChanged(
                field=str(change["field"]), old=str(change["old"]), new=str(change["new"])
            )
        if seed_warning is not None and not change_run:
            yield seed_warning
        for name, source in sources.items():
            if change_run and str(name) not in only:
                continue
            try:
                fragments = source()
            except Exception as exc:  # noqa: BLE001 — a failed source is recorded, not raised
                yield SessionWarning(
                    session_id=session_id,
                    kind=SessionWarningKind.FRAGMENT_SOURCE_FAILED,
                    seed_tokens=0,
                    driver_context_tokens=0,
                    source_name=str(name),
                    detail=describe_error(exc),
                )
                continue
            if change_run and not fragments:
                fragments = [
                    PromptFragment(
                        source=str(name), text="", precedence=0, provenance={"cleared": True}
                    )
                ]
            for fragment in fragments:
                if generation is not None:
                    fragment = PromptFragment(
                        source=fragment.source,
                        text=fragment.text,
                        precedence=fragment.precedence,
                        provenance={**fragment.provenance, "generation": int(generation)},
                    )
                yield fragment
        if continued_session is not None and not change_run:
            for continued_event in continued_session_events(continued_session):
                yield continued_event

    return lambda: _session_prompt


__all__ = ["Source", "session_prompt_producer_factory", "session_prompt_sources"]
