# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The settings a person may change on a session: tools, per-turn text, driver parameters, bundle,
controls, language and driver, each checked and written through the catalog."""

from __future__ import annotations

import re
from typing import Any, cast

from topologies.session.prompt_assembly.guidance_bundles.bundles import load_bundle
from topologies.session.model_drivers.responders import DriverParamKey
from topologies.session.session_management.session_catalog.catalog import SessionCatalog
from topologies.session.session_management.session_catalog.manifest import SessionManifest
from topologies.session.session_management.session_catalog.manifest import check_controls


class ManifestEdits:
    def __init__(self, catalog: SessionCatalog) -> None:
        self._catalog = catalog

    def set_tools(self, session_id: str, tools: tuple[str, ...] | None) -> SessionManifest:
        if self._catalog.get(session_id) is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        return self._catalog.update(session_id, tools=tools)

    def set_per_turn(self, session_id: str, per_turn: str) -> SessionManifest:
        if self._catalog.get(session_id) is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        return self._catalog.update(session_id, per_turn=per_turn)

    def set_driver_params(self, session_id: str, params: dict[str, Any] | None) -> SessionManifest:
        if self._catalog.get(session_id) is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        if params is not None:
            allowed: dict[DriverParamKey, type | tuple[type, ...]] = {
                DriverParamKey.THINK: bool,
                DriverParamKey.MAX_TOKENS: int,
                DriverParamKey.TIMEOUT: (int, float),
                DriverParamKey.CONTEXT_LENGTH: int,
                DriverParamKey.DRIVER_VERSION: str,
                DriverParamKey.CACHE_LAYOUT: bool,
                DriverParamKey.SCRIPT: list,
                DriverParamKey.REASONING_EFFORT: str,
            }
            allowed_names = {k.value for k in allowed}
            unknown = set(params.keys()) - allowed_names
            if unknown:
                raise ValueError(
                    f"driver_params: unknown keys {sorted(unknown)}; "
                    f"allowed: {sorted(allowed_names)}"
                )
            for key_enum, expected in allowed.items():
                key = key_enum.value
                if key not in params:
                    continue
                value = params[key]
                if key_enum is DriverParamKey.CACHE_LAYOUT and not isinstance(value, bool):
                    raise ValueError(
                        f"driver_params.cache_layout must be a bool; got {type(value).__name__}"
                    )
                if key_enum is DriverParamKey.THINK and not isinstance(value, bool):
                    raise ValueError(
                        f"driver_params.think must be a bool; got {type(value).__name__}"
                    )
                if (
                    expected is not str
                    and key_enum not in (DriverParamKey.THINK, DriverParamKey.CACHE_LAYOUT)
                    and isinstance(value, bool)
                ):
                    raise ValueError(f"driver_params.{key} must be numeric, not bool")
                if not isinstance(value, expected):
                    exp_name = (
                        expected.__name__
                        if isinstance(expected, type)
                        else "|".join(t.__name__ for t in expected)
                    )
                    raise ValueError(
                        f"driver_params.{key} must be {exp_name}; got {type(value).__name__}"
                    )
                if key_enum is DriverParamKey.SCRIPT and not all(
                    isinstance(step, list)
                    and len(step) == 2
                    and isinstance(step[0], str)
                    and isinstance(step[1], list)
                    for step in cast(list[Any], value)
                ):
                    raise ValueError("driver_params.script must be a list of [tool, args] pairs")
                if key_enum is DriverParamKey.REASONING_EFFORT and not (
                    isinstance(value, str) and re.fullmatch(r"[a-z][a-z0-9-]{0,15}", value)
                ):
                    raise ValueError(
                        f"driver_params.reasoning_effort must match [a-z][a-z0-9-]{{0,15}}; "
                        f"got {value!r}"
                    )
                if key_enum is DriverParamKey.MAX_TOKENS:
                    v_int = cast(int, value)
                    if v_int < 0:
                        raise ValueError(f"driver_params.max_tokens must be ≥ 0; got {v_int}")
                if key_enum is DriverParamKey.CONTEXT_LENGTH:
                    v_int = cast(int, value)
                    if v_int < 1:
                        raise ValueError(f"driver_params.num_ctx must be ≥ 1; got {v_int}")
                if key_enum is DriverParamKey.TIMEOUT:
                    v_num = cast(float, value)
                    if v_num <= 0:
                        raise ValueError(f"driver_params.timeout must be > 0; got {v_num}")
        return self._catalog.update(session_id, driver_params=params)

    def set_bundle(self, session_id: str, bundle: str | None) -> SessionManifest:
        if self._catalog.get(session_id) is None:
            raise KeyError(f"unknown session_id {session_id!r}")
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
        if self._catalog.get(session_id) is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        check_controls(length, tone, handoff)
        return self._catalog.update(session_id, length=length, tone=tone, handoff=handoff)

    def set_language(self, session_id: str, language: bool) -> SessionManifest:
        if self._catalog.get(session_id) is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        return self._catalog.update(session_id, language=language)

    def set_driver(self, session_id: str, driver: str) -> SessionManifest:
        if self._catalog.get(session_id) is None:
            raise KeyError(f"unknown session_id {session_id!r}")
        return self._catalog.update(session_id, driver=driver)
