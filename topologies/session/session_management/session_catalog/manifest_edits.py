# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The settings a person may change on a session, each checked and written through the catalog."""

from __future__ import annotations

import re
from collections.abc import Callable, Mapping
from typing import Any, Final

from topologies.session.model_drivers.responders import DriverParamKey
from topologies.session.prompt_assembly.guidance_bundles.bundles import load_bundle
from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.manifest import check_controls

type _Check = Callable[[DriverParamKey, object], None]

_EFFORT_LEVEL = re.compile(r"[a-z][a-z0-9-]{0,15}")


def _refusal(key: DriverParamKey, rule: str) -> ValueError:
    return ValueError(f"driver_params.{key} must {rule}")


def _check_flag(key: DriverParamKey, value: object) -> None:
    if not isinstance(value, bool):
        raise _refusal(key, f"be a bool; got {type(value).__name__}")


def _text_of(key: DriverParamKey, value: object) -> str:
    if not isinstance(value, str):
        raise _refusal(key, f"be str; got {type(value).__name__}")
    return value


def _check_text(key: DriverParamKey, value: object) -> None:
    _text_of(key, value)


def _check_level(key: DriverParamKey, value: object) -> None:
    level = _text_of(key, value)
    if not _EFFORT_LEVEL.fullmatch(level):
        raise _refusal(key, f"match {_EFFORT_LEVEL.pattern}; got {level!r}")


def _held_as[Kind](key: DriverParamKey, value: object, *kinds: type[Kind]) -> Kind:
    if isinstance(value, bool):
        raise _refusal(key, "be numeric, not bool")
    if not isinstance(value, kinds):
        names = "|".join(kind.__name__ for kind in kinds)
        raise _refusal(key, f"be {names}; got {type(value).__name__}")
    return value


def _whole_number_from(least: int) -> _Check:
    def check(key: DriverParamKey, value: object) -> None:
        number = _held_as(key, value, int)
        if number < least:
            raise _refusal(key, f"be ≥ {least}; got {number}")

    return check


def _check_seconds(key: DriverParamKey, value: object) -> None:
    seconds = _held_as(key, value, int, float)
    if seconds <= 0:
        raise _refusal(key, f"be > 0; got {seconds}")


def _is_tool_call(step: object) -> bool:
    return (
        isinstance(step, list)
        and len(step) == 2
        and isinstance(step[0], str)
        and isinstance(step[1], list)
    )


def _check_script(key: DriverParamKey, value: object) -> None:
    if not all(_is_tool_call(step) for step in _held_as(key, value, list)):
        raise _refusal(key, "be a list of [tool, args] pairs")


_CHECKS: Final[dict[DriverParamKey, _Check]] = {
    DriverParamKey.THINK: _check_flag,
    DriverParamKey.MAX_TOKENS: _whole_number_from(0),
    DriverParamKey.TIMEOUT: _check_seconds,
    DriverParamKey.CONTEXT_LENGTH: _whole_number_from(1),
    DriverParamKey.DRIVER_VERSION: _check_text,
    DriverParamKey.CACHE_LAYOUT: _check_flag,
    DriverParamKey.SCRIPT: _check_script,
    DriverParamKey.REASONING_EFFORT: _check_level,
}


def _check_driver_settings(given: Mapping[str, Any]) -> None:
    allowed = {key.value for key in _CHECKS}
    unknown = set(given) - allowed
    if unknown:
        raise ValueError(
            f"driver_params: unknown keys {sorted(unknown)}; allowed: {sorted(allowed)}"
        )
    for key, check in _CHECKS.items():
        if key in given:
            check(key, given[key])


class ManifestEdits:
    def __init__(self, catalog: SessionCatalog) -> None:
        self._catalog = catalog

    def set_tools(self, session_id: str, tools: tuple[str, ...] | None) -> SessionManifest:
        return self._catalog.update(session_id, tools=tools)

    def set_per_turn(self, session_id: str, per_turn: str) -> SessionManifest:
        return self._catalog.update(session_id, per_turn=per_turn)

    def set_driver_params(self, session_id: str, params: dict[str, Any] | None) -> SessionManifest:
        self._refuse_unknown(session_id)
        if params is not None:
            _check_driver_settings(params)
        return self._catalog.update(session_id, driver_params=params)

    def set_bundle(self, session_id: str, bundle: str | None) -> SessionManifest:
        self._refuse_unknown(session_id)
        if bundle is not None:
            load_bundle(bundle)
        return self._catalog.update(session_id, bundle=bundle)

    def set_controls(
        self,
        session_id: str,
        *,
        length: str | None,
        tone: str | None,
        handoff: str | None = None,
    ) -> SessionManifest:
        self._refuse_unknown(session_id)
        check_controls(length, tone, handoff)
        return self._catalog.update(session_id, length=length, tone=tone, handoff=handoff)

    def set_language(self, session_id: str, *, language: bool) -> SessionManifest:
        return self._catalog.update(session_id, language=language)

    def set_driver(self, session_id: str, driver: str) -> SessionManifest:
        return self._catalog.update(session_id, driver=driver)

    def _refuse_unknown(self, session_id: str) -> None:
        if self._catalog.get(session_id) is None:
            raise KeyError(f"unknown session_id {session_id!r}")
