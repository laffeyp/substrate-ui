# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The `interrupt_fragment` Producer, which tells the model that the user asked it to stop.

An `InterruptRequested` from the session's input starts it, and it writes the directive as one
prompt fragment. The fragment's precedence puts it late in the prompt, close to what the model does
next, and it stands in the next prompt alone.
"""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable, Mapping

from topologies.session.events import PromptFragment
from topologies.session.session_vocabulary.prompt_sources import PromptSource

_PRECEDENCE = 95

_DIRECTIVE = (
    "[The user requested an interrupt. The previous tool's result is in your transcript. "
    "Do not start another tool this turn. Return a concise final answer summarising where "
    "the task stands, what has been verified, and what remains open.]"
)


type InterruptBody = Callable[[Mapping[str, str]], AsyncIterator[PromptFragment]]


def interrupt_fragment_producer_factory() -> Callable[[], InterruptBody]:
    async def _interrupt(asked: Mapping[str, str]) -> AsyncIterator[PromptFragment]:
        yield PromptFragment(
            source=PromptSource.INTERRUPT,
            text=_DIRECTIVE,
            precedence=_PRECEDENCE,
            provenance={"tier": str(asked["tier"]), "source": str(asked["source"])},
        )

    return lambda: _interrupt


__all__ = ["interrupt_fragment_producer_factory"]
