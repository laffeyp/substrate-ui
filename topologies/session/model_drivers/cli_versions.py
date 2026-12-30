# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The models of each driver, as its program lists them, and the argv that runs one."""

from __future__ import annotations

import subprocess
import time
from collections.abc import Callable, Sequence
from enum import StrEnum
from typing import Any

import msgspec
from msgspec import UNSET, Struct, UnsetType

from topologies.session.model_drivers.cli_catalog import KNOWN_CLI_ADAPTERS
from topologies.session.exceptions import ModelListError
from topologies.session.exceptions import ProgramError
from topologies.session.model_drivers.driver import Driver, ModelFamily, ModelPin, ReasoningLevels

_VERSION_CACHE_TTL_S = 300.0
_LIST_TIMEOUT_S = 30.0


class ListSource(StrEnum):
    LIVE = "live"
    UNREAD = "unread"


class VersionTree(Struct, frozen=True):
    families: tuple[ModelFamily, ...]
    default_family: str | None
    source: ListSource
    default_pin_id: str | None | UnsetType = UNSET
    reasoning: dict[str, tuple[str, ...]] = {}
    context_windows: dict[str, int] = {}
    default_reasoning: dict[str, str] = {}
    unread: str | None = None

    def pin(self, version: str | None) -> ModelPin | None:
        wanted = self.default_family if version is None else version
        for family in self.families:
            if family.id == wanted:
                return family.pin(family.default_pin)
            if version is not None and (pin := family.pin(version)) is not None:
                return pin
        return None

    def levels_of(self, picked: str | None) -> ReasoningLevels:
        model = picked or self.default_family or ""
        return ReasoningLevels(self.reasoning.get(model, ()), self.default_reasoning.get(model))

    def window_of(self, picked: str | None) -> int | None:
        return self.context_windows.get(picked or self.default_family or "")


def _one_pin_family(model_id: str, label: str, flag: str) -> ModelFamily:
    return ModelFamily(model_id, label, model_id, (ModelPin(model_id, label, (flag, model_id)),))


class _CodexLevel(Struct):
    effort: str


class _CodexModel(Struct):
    slug: str
    display_name: str
    visibility: str
    priority: int
    max_context_window: int
    supported_reasoning_levels: list[_CodexLevel]
    default_reasoning_level: str | None = None


class _CodexModels(Struct):
    models: list[_CodexModel]


def parse_codex_models(text: str) -> VersionTree:
    try:
        answer = msgspec.json.decode(text, type=_CodexModels)
    except (msgspec.ValidationError, msgspec.DecodeError) as error:
        raise ModelListError(f"the list did not decode: {error}") from error
    listed = sorted(
        (model for model in answer.models if model.visibility == "list"),
        key=lambda model: model.priority,
    )
    if not listed:
        raise ModelListError("the list names no listed model")
    return VersionTree(
        families=tuple(_one_pin_family(model.slug, model.display_name, "-m") for model in listed),
        default_family=listed[0].slug,
        source=ListSource.LIVE,
        reasoning={
            model.slug: tuple(level.effort for level in model.supported_reasoning_levels)
            for model in listed
        },
        context_windows={model.slug: model.max_context_window for model in listed},
        default_reasoning={
            model.slug: model.default_reasoning_level
            for model in listed
            if model.default_reasoning_level is not None
        },
    )


class _GrokEffort(Struct):
    id: str
    default: bool = False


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


def _grok_session_new(text: str) -> _GrokModels:
    last: msgspec.MsgspecError | None = None
    for line in text.splitlines():
        try:
            return msgspec.json.decode(line, type=_GrokReply).result.models
        except (msgspec.ValidationError, msgspec.DecodeError) as error:
            last = error
    raise ModelListError(f"no line of the answer is a session/new reply: {last}") from last


def parse_grok_models(text: str) -> VersionTree:
    models = _grok_session_new(text)
    listed = models.available_models
    if not listed:
        raise ModelListError("the session/new reply names no model")
    return VersionTree(
        families=tuple(_one_pin_family(model.model_id, model.name, "-m") for model in listed),
        default_family=models.current_model_id,
        source=ListSource.LIVE,
        reasoning={
            model.model_id: tuple(effort.id for effort in model.meta.reasoning_efforts)
            for model in listed
        },
        context_windows={
            model.model_id: model.meta.context_window
            for model in listed
            if model.meta.context_window is not None
        },
        default_reasoning={
            model.model_id: effort.id
            for model in listed
            for effort in model.meta.reasoning_efforts
            if effort.default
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


def _claude_initialize(text: str) -> list[_ClaudeModel]:
    last: msgspec.MsgspecError | None = None
    for line in text.splitlines():
        try:
            return msgspec.json.decode(line, type=_ClaudeControlResponse).response.response.models
        except (msgspec.ValidationError, msgspec.DecodeError) as error:
            last = error
    raise ModelListError(f"no line of the answer is an initialize reply: {last}") from last


def parse_claude_models(text: str) -> VersionTree:
    listed = _claude_initialize(text)
    if not listed:
        raise ModelListError("the initialize reply names no model")
    return VersionTree(
        families=tuple(
            _one_pin_family(model.value, model.display_name, "--model") for model in listed
        ),
        default_family=listed[0].value,
        source=ListSource.LIVE,
        reasoning={model.value: tuple(model.supported_effort_levels) for model in listed},
    )


_LIST_PARSERS: dict[str, Callable[[str], VersionTree]] = {
    "claude": parse_claude_models,
    "codex": parse_codex_models,
    "grok": parse_grok_models,
}


def _unread(reason: str) -> VersionTree:
    return VersionTree(families=(), default_family=None, source=ListSource.UNREAD, unread=reason)


def program_answer(command: Sequence[str], asked: bytes) -> str:
    try:
        run = subprocess.run(
            command,
            input=asked.decode(),
            capture_output=True,
            text=True,
            timeout=_LIST_TIMEOUT_S,
        )
    except (OSError, subprocess.SubprocessError) as error:
        raise ProgramError(f"{' '.join(command)}: {error}") from error
    if run.returncode != 0:
        said = (run.stderr or run.stdout).strip().splitlines()
        raise ProgramError(
            f"{' '.join(command)} exited {run.returncode}" + (f": {said[-1]}" if said else "")
        )
    return run.stdout


def _listed_tree(driver: Driver) -> VersionTree:
    parse = _LIST_PARSERS.get(driver.name)
    if parse is None or not driver.list_command:
        return _unread(f"{driver.name} has no command that lists its models")
    try:
        answer = program_answer(driver.list_command, driver.list_input)
    except ProgramError as error:
        return _unread(str(error))
    try:
        return parse(answer)
    except ModelListError as error:
        return _unread(f"{' '.join(driver.list_command)}: {error}")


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
        tree = _listed_tree(driver)
        if tree.source is ListSource.LIVE:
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


def _grok_effort(command: list[str], level: str) -> list[str]:
    return [*command, "--reasoning-effort", level]


_EFFORT_ARGV: dict[str, Callable[[list[str], str], list[str]]] = {
    "claude": _claude_effort,
    "codex": _codex_effort,
    "grok": _grok_effort,
}


def effort_argv(name: str, level: str, command: list[str]) -> list[str]:
    with_effort = _EFFORT_ARGV.get(name)
    if level == "off" or with_effort is None:
        return command
    return with_effort(command, level)
