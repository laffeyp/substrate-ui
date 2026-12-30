# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `session_prompt` Producer, which writes the fragments a session's prompts are built from.

When a session opens it writes a warning if the seed leaves no room, the fragments of each source
the session names, and the events of a conversation it continues. When a setting has changed it
writes the change and the fragments of the sources that the change rewrites.

A source builds all its fragments before one is written. One that raises writes none: a warning
names it and its error, and the others go on.
"""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable, Iterator, Mapping
from pathlib import Path
from typing import Any

import msgspec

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
    tools_withheld: str = "",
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
    if tools or tools_withheld:
        sources[PromptSource.TOOLS_SUITE] = lambda: tools_suite_fragments(tools)
    return sources


def _written_by(
    name: PromptSource, source: Source, session_id: str
) -> list[PromptFragment] | SessionWarning:
    try:
        return source()
    except Exception as error:  # noqa: BLE001 — a failed source is recorded, not raised
        return SessionWarning(
            session_id=session_id,
            kind=SessionWarningKind.FRAGMENT_SOURCE_FAILED,
            seed_tokens=0,
            context_window=0,
            source_name=str(name),
            detail=describe_error(error),
        )


def _of_generation(fragment: PromptFragment, generation: object) -> PromptFragment:
    if generation is None:
        return fragment
    provenance = {**fragment.provenance, "generation": generation}
    return msgspec.structs.replace(fragment, provenance=provenance)


def _change_events(
    session_id: str,
    sources: dict[PromptSource, Source],
    changed: Mapping[str, Any],
    tools_withheld: str,
) -> Iterator[SessionChanged | SessionWarning | PromptFragment]:
    for change in changed["changes"]:
        field = str(change["field"])
        yield SessionChanged(
            field=field,
            old=str(change["old"]),
            new=str(change["new"]),
            tools_withheld=tools_withheld if field == "driver" else "",
        )
    for name in [name for name in sources if name in changed["only"]]:
        written = _written_by(name, sources[name], session_id)
        if isinstance(written, SessionWarning):
            yield written
            continue
        cleared = PromptFragment(
            source=str(name), text="", precedence=0, provenance={"cleared": True}
        )
        for fragment in written or [cleared]:
            yield _of_generation(fragment, changed.get("generation"))


def session_prompt_producer_factory(
    *,
    session_id: str,
    sources: dict[PromptSource, Source],
    seed_warning: SessionWarning | None,
    continued_session: dict[str, Any] | None = None,
    tools_withheld: str = "",
) -> Callable[[], Callable[[Mapping[str, Any]], AsyncIterator[Any]]]:
    def opening_events() -> Iterator[Any]:
        if seed_warning is not None:
            yield seed_warning
        for name, source in sources.items():
            written = _written_by(name, source, session_id)
            yield from [written] if isinstance(written, SessionWarning) else written
        if continued_session is not None:
            yield from continued_session_events(continued_session)

    async def _session_prompt(given: Mapping[str, Any]) -> AsyncIterator[Any]:
        is_change = given.get("changes") is not None
        events = (
            _change_events(session_id, sources, given, tools_withheld)
            if is_change
            else opening_events()
        )
        for event in events:
            yield event

    return lambda: _session_prompt


__all__ = ["Source", "session_prompt_producer_factory", "session_prompt_sources"]
