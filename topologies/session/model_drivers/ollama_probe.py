# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What an Ollama model can do: its class, whether it thinks, whether it takes tools, and its
reasoning levels."""

from __future__ import annotations

import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import msgspec
from substrate_language_models.ollama.connection import ollama_base_url

from topologies.session.model_drivers.cli_catalog import KNOWN_CLI_ADAPTERS
from topologies.session.model_drivers.driver import ReasoningLevels
from topologies.session.model_drivers.model_class import ModelClass, classify


@dataclass(frozen=True)
class OllamaAnswer:
    parameter_size: object
    thinks: bool
    reasoning: ReasoningLevels
    capabilities: tuple[str, ...]
    takes_tools: bool


def _level_named(value: object) -> str | None:
    if value is True:
        return "on"
    return value if isinstance(value, str) else None


def thinking_to_levels(thinking: object) -> ReasoningLevels:
    if not isinstance(thinking, dict) or not isinstance(thinking.get("values"), list):
        return ReasoningLevels()
    values = thinking["values"]
    return ReasoningLevels(
        levels=tuple(level for value in values if (level := _level_named(value)) is not None),
        default=_level_named(thinking.get("default")),
        can_disable=any(value is False for value in values),
    )


class OllamaProbe:
    def __init__(self, on_unreachable: Callable[[str, BaseException], None] | None = None) -> None:
        self._answers: dict[str, OllamaAnswer] = {}
        self._on_unreachable = on_unreachable
        self._unreachable = False

    def fetch(self, name: str) -> dict[str, Any]:
        request = urllib.request.Request(  # noqa: S310 - localhost
            f"{ollama_base_url()}/api/show",
            data=msgspec.json.encode({"name": name}),
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(request, timeout=3) as response:  # noqa: S310
            return msgspec.json.decode(response.read())  # type: ignore[no-any-return]

    def answer(self, name: str) -> OllamaAnswer | None:
        if name in self._answers:
            return self._answers[name]
        try:
            info = self.fetch(name)
            capabilities = tuple(info.get("capabilities") or ())
            answer = OllamaAnswer(
                parameter_size=(info.get("details") or {}).get("parameter_size"),
                thinks="thinking" in capabilities,
                reasoning=thinking_to_levels(info.get("thinking")),
                capabilities=capabilities,
                takes_tools=not capabilities or "tools" in capabilities,
            )
        except Exception as exc:  # noqa: BLE001 — Ollama unreachable: answer the default, cache nothing
            if not self._unreachable and self._on_unreachable is not None:
                self._on_unreachable(name, exc)
            self._unreachable = True
            return None
        self._unreachable = False
        self._answers[name] = answer
        return answer

    def model_class(self, name: str) -> str:
        if name in KNOWN_CLI_ADAPTERS:
            return ModelClass.HARNESS_AGENT
        if name == "deterministic":
            return ""
        answer = self.answer(name)
        return classify(answer.parameter_size if answer is not None else None)

    def supports_thinking(self, name: str) -> bool:
        answer = self.answer(name)
        return True if answer is None else answer.thinks

    def takes_tools(self, name: str) -> bool:
        if name in KNOWN_CLI_ADAPTERS or name == "deterministic":
            return True
        answer = self.answer(name)
        return True if answer is None else answer.takes_tools

    def capabilities(self, name: str) -> tuple[str, ...]:
        answer = self.answer(name)
        return () if answer is None else answer.capabilities

    def tools_withheld(self, name: str) -> str:
        if self.takes_tools(name):
            return ""
        listed = ", ".join(self.capabilities(name))
        return f"{name} declares no tools in Ollama's /api/show (capabilities: {listed})"

    def reasoning(self, name: str) -> ReasoningLevels:
        if name in KNOWN_CLI_ADAPTERS or name == "deterministic":
            return ReasoningLevels()
        answer = self.answer(name)
        return ReasoningLevels() if answer is None else answer.reasoning
