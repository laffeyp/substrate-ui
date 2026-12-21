# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""An Ollama driver that streams written chunks, one script for each call, and asks no server."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator, Mapping, Sequence

from substrate_language_models.ollama.responder import OllamaResponder

type Script = Sequence[Mapping[str, object]]

SECONDS_BETWEEN_CHUNKS = 0.02


class ScriptedOllama(OllamaResponder):
    def __init__(self, name: str, scripts: Sequence[Script]) -> None:
        super().__init__(name, think=True)
        self.calls: list[tuple[list[dict[str, object]] | None, str, tuple[str, ...]]] = []
        self._scripts = scripts

    def vision_capable(self) -> bool:
        return False

    async def astream_chat(
        self,
        prompt: str,
        tools: list[dict[str, object]] | None = None,
        system: str = "",
        images: tuple[str, ...] = (),
    ) -> AsyncIterator[dict[str, object]]:
        script = self._scripts[len(self.calls)]
        self.calls.append((tools, system, images))
        for chunk in script:
            await asyncio.sleep(SECONDS_BETWEEN_CHUNKS)
            yield dict(chunk)
