# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The models of each driver, as its program lists them or as the catalog does, and the argv that
runs one."""

from __future__ import annotations

import subprocess
import time
from collections import defaultdict
from collections.abc import Callable
from typing import Any

import msgspec
from msgspec import UNSET, Struct, UnsetType

from topologies.session.model_drivers.cli_catalog import KNOWN_CLI_ADAPTERS
from topologies.session.model_drivers.driver import Driver, ModelFamily, ModelPin

_VERSION_CACHE_TTL_S = 300.0
_LIST_TIMEOUT_S = 6.0
_DEFAULT_MARK = "(default)"


class VersionTree(Struct, frozen=True):
    families: tuple[ModelFamily, ...]
    default_family: str | None
    source: str
    default_pin_id: str | None | UnsetType = UNSET
    reasoning: dict[str, tuple[str, ...]] = {}
    context_windows: dict[str, int] = {}

    def pin(self, version: str | None) -> ModelPin | None:
        wanted = self.default_family if version is None else version
        for family in self.families:
            if family.id == wanted:
                return family.pin(family.default_pin)
            if version is not None and (pin := family.pin(version)) is not None:
                return pin
        return None


def _listed_model(line: str) -> str | None:
    words = line.split()
    if not words or not words[0][0].isalpha() or words[0].endswith(":"):
        return None
    if len(words) > 1 and words[1] not in ("-", _DEFAULT_MARK):
        return None
    return words[0]


def parse_cursor_agent_list_models(text: str) -> VersionTree | None:
    listed = [
        (model, line) for line in text.splitlines() if (model := _listed_model(line)) is not None
    ]
    if not listed:
        return None
    families: defaultdict[str, list[ModelPin]] = defaultdict(list)
    for model, _line in listed:
        families[model.split("-")[0]].append(ModelPin(model, model, ("--model", model)))
    return VersionTree(
        families=tuple(
            ModelFamily(family, family.capitalize(), pins[0].id, tuple(pins))
            for family, pins in families.items()
        ),
        default_family=next(iter(families)),
        source="live",
        default_pin_id=next((model for model, line in listed if _DEFAULT_MARK in line), None),
    )


class _CodexLevel(Struct):
    effort: str


class _CodexModel(Struct):
    slug: str
    display_name: str
    visibility: str
    priority: int
    max_context_window: int
    supported_reasoning_levels: list[_CodexLevel]


class _CodexModels(Struct):
    models: list[_CodexModel]


def parse_codex_models(text: str) -> VersionTree | None:
    try:
        answer = msgspec.json.decode(text, type=_CodexModels)
    except (msgspec.ValidationError, msgspec.DecodeError):
        return None
    listed = sorted(
        (model for model in answer.models if model.visibility == "list"),
        key=lambda model: model.priority,
    )
    if not listed:
        return None
    return VersionTree(
        families=tuple(
            ModelFamily(
                model.slug,
                model.display_name,
                model.slug,
                (ModelPin(model.slug, model.display_name, ("-m", model.slug)),),
            )
            for model in listed
        ),
        default_family=listed[0].slug,
        source="live",
        reasoning={
            model.slug: tuple(level.effort for level in model.supported_reasoning_levels)
            for model in listed
        },
        context_windows={model.slug: model.max_context_window for model in listed},
    )


class _GrokEffort(Struct):
    id: str


class _GrokModelMeta(Struct, rename="camel"):
    context_window: int | None = None
    reasoning_efforts: list[_GrokEffort] = []


class _GrokModel(Struct):
    model_id: str = msgspec.field(name="modelId")
    name: str
    meta: _GrokModelMeta = msgspec.field(default_factory=_GrokModelMeta, name="_meta")


class _GrokModels(Struct, rename="camel"):
    current_model_id: str
    available_models: list[_GrokModel]


class _GrokSessionNew(Struct):
    models: _GrokModels


class _GrokReply(Struct):
    result: _GrokSessionNew


def _grok_session_new(text: str) -> _GrokModels | None:
    for line in text.splitlines():
        try:
            return msgspec.json.decode(line, type=_GrokReply).result.models
        except (msgspec.ValidationError, msgspec.DecodeError):
            continue
    return None


def parse_grok_models(text: str) -> VersionTree | None:
    models = _grok_session_new(text)
    if models is None or not models.available_models:
        return None
    listed = models.available_models
    return VersionTree(
        families=tuple(
            ModelFamily(
                model.model_id,
                model.name,
                model.model_id,
                (ModelPin(model.model_id, model.name, ("-m", model.model_id)),),
            )
            for model in listed
        ),
        default_family=models.current_model_id,
        source="live",
        reasoning={
            model.model_id: tuple(effort.id for effort in model.meta.reasoning_efforts)
            for model in listed
        },
        context_windows={
            model.model_id: model.meta.context_window
            for model in listed
            if model.meta.context_window is not None
        },
    )


class _ClaudeModel(Struct, rename="camel"):
    value: str
    display_name: str
    supported_effort_levels: list[str] = []


class _ClaudeInitialize(Struct):
    models: list[_ClaudeModel]


class _ClaudeControl(Struct):
    response: _ClaudeInitialize


class _ClaudeControlResponse(Struct, tag="control_response", tag_field="type"):
    response: _ClaudeControl


def _claude_initialize(text: str) -> list[_ClaudeModel] | None:
    for line in text.splitlines():
        try:
            return msgspec.json.decode(line, type=_ClaudeControlResponse).response.response.models
        except (msgspec.ValidationError, msgspec.DecodeError):
            continue
    return None


def parse_claude_models(text: str) -> VersionTree | None:
    listed = _claude_initialize(text)
    if not listed:
        return None
    return VersionTree(
        families=tuple(
            ModelFamily(
                model.value,
                model.display_name,
                model.value,
                (ModelPin(model.value, model.display_name, ("--model", model.value)),),
            )
            for model in listed
        ),
        default_family=listed[0].value,
        source="live",
        reasoning={model.value: tuple(model.supported_effort_levels) for model in listed},
    )


_LIST_PARSERS: dict[str, Callable[[str], VersionTree | None]] = {
    "claude": parse_claude_models,
    "cursor-agent": parse_cursor_agent_list_models,
    "codex": parse_codex_models,
    "grok": parse_grok_models,
}


def _listed_tree(driver: Driver) -> VersionTree | None:
    parse = _LIST_PARSERS.get(driver.name)
    if parse is None or not driver.list_command:
        return None
    try:
        listing = subprocess.run(
            driver.list_command,
            input=driver.list_input.decode(),
            capture_output=True,
            text=True,
            timeout=_LIST_TIMEOUT_S,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return parse(listing.stdout) if listing.returncode == 0 else None


def _curated_tree(driver: Driver) -> VersionTree:
    return VersionTree(driver.versions, driver.default_family, "curated")


class CliVersions:
    def __init__(self) -> None:
        self._probed: dict[str, tuple[float, VersionTree]] = {}

    def probe(self, name: str) -> VersionTree:
        now = time.monotonic()
        if name in self._probed:
            probed_at, known = self._probed[name]
            if now - probed_at < _VERSION_CACHE_TTL_S:
                return known
        driver = KNOWN_CLI_ADAPTERS.get(name, Driver(name=name))
        tree = _listed_tree(driver) or _curated_tree(driver)
        self._probed[name] = (now, tree)
        return tree

    def command(self, name: str, version: str | None = None) -> list[str] | None:
        driver = KNOWN_CLI_ADAPTERS.get(name)
        if driver is None:
            return None
        pin = self.probe(name).pin(version)
        return [*driver.command, *driver.isolation_flags, *(pin.flag if pin is not None else ())]


def cache_layout_refusal(driver_name: str, settings: dict[str, Any] | None) -> str | None:
    if not settings or not settings.get("cache_layout"):
        return None
    driver = KNOWN_CLI_ADAPTERS.get(driver_name)
    if driver is not None and driver.system_flag:
        return None
    return (
        "driver_params.cache_layout needs a driver with a system channel flag; "
        f"{driver_name!r} has none"
    )


def _claude_effort(command: list[str], level: str) -> list[str]:
    return [*command, "--effort", level]


def _codex_effort(command: list[str], level: str) -> list[str]:
    return [*command, "-c", f"model_reasoning_effort={level}"]


def _cursor_agent_effort(command: list[str], level: str) -> list[str]:
    if "--model" not in command[:-1]:
        return command
    place = command.index("--model") + 1
    return [*command[:place], f"{command[place]}[effort={level}]", *command[place + 1 :]]


_EFFORT_ARGV: dict[str, Callable[[list[str], str], list[str]]] = {
    "claude": _claude_effort,
    "codex": _codex_effort,
    "cursor-agent": _cursor_agent_effort,
}


def effort_argv(name: str, level: str, command: list[str]) -> list[str]:
    with_effort = _EFFORT_ARGV.get(name)
    if level == "off" or with_effort is None:
        return command
    return with_effort(command, level)
