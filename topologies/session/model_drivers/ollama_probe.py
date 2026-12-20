# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""What an Ollama model can do: its class, whether it thinks, its reasoning levels."""

from __future__ import annotations

import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

import msgspec
from substrate_language_models.ollama.connection import ollama_base_url

from topologies.session.model_drivers.cli_catalog import KNOWN_CLI_ADAPTERS
from topologies.session.model_drivers.model_class import classify


@dataclass(frozen=True)
class OllamaAnswer:
    parameter_size: object
    thinks: bool
    reasoning: dict[str, Any]


def thinking_to_levels(thinking: Any) -> dict[str, Any]:
    values = thinking.get("values") if isinstance(thinking, dict) else None
    if not isinstance(values, list):
        return {"levels": [], "default": None, "can_disable": False}
    levels: list[str] = []
    can_disable = False
    for v in values:
        if v is False:
            can_disable = True
        elif v is True:
            levels.append("on")
        elif isinstance(v, str):
            levels.append(v)
    raw_default = thinking.get("default")
    default = (
        "on" if raw_default is True else (raw_default if isinstance(raw_default, str) else None)
    )
    return {"levels": levels, "default": default, "can_disable": can_disable}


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
            answer = OllamaAnswer(
                parameter_size=(info.get("details") or {}).get("parameter_size"),
                thinks="thinking" in (info.get("capabilities") or []),
                reasoning=thinking_to_levels(info.get("thinking")),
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
            return classify(is_cli=True)
        if name == "deterministic":
            return ""
        answer = self.answer(name)
        if answer is None:
            return classify(is_cli=False)
        return classify(is_cli=False, parameter_size=answer.parameter_size)

    def supports_thinking(self, name: str) -> bool:
        answer = self.answer(name)
        return True if answer is None else answer.thinks

    def reasoning(self, name: str) -> dict[str, Any]:
        if name in KNOWN_CLI_ADAPTERS:
            levels = KNOWN_CLI_ADAPTERS[name].get("reasoning_levels") or []
            return {"levels": list(levels), "default": None, "can_disable": False}
        if name == "deterministic":
            return {"levels": [], "default": None, "can_disable": False}
        answer = self.answer(name)
        if answer is None:
            return {"levels": [], "default": None, "can_disable": False}
        return answer.reasoning
