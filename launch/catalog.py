# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""An application and its manifest: schema, slots, the scan of `manifests/`, the wire form."""



"""
NOTE: WHAT does this launch? launch/ ... launches what? Pretty unclear from its design.
I don't know if the separation between what I would call the server side stuff and the presentation side stuff, right? Electron and React, right? And then the server side stuff, I don't know if that's correctly boundary. Does it have the correct boundary?
"""
from __future__ import annotations

import tomllib
from collections.abc import Iterator
from enum import StrEnum
from importlib.resources import as_file, files
from pathlib import Path
from typing import Any

from msgspec import Struct


class SlotKind(StrEnum):
    PROSE = "prose"
    LINE = "line"
    BOOL = "bool"
    INT = "int"
    CHOICE = "choice"


class ApplicationRuns(StrEnum):
    ONE_SHOT = "one-shot"
    SESSION = "session"
    SESSION_COMPOSITE = "session_composite"


class ManifestError(Exception):
    def __init__(self, path: Path, cause: str) -> None:
        super().__init__(f"application manifest at {path}: {cause}")
        self.path = path
        self.cause = cause


class SlotSpec(Struct, frozen=True):
    kind: str
    required: bool = False
    default: Any = None
    choices: tuple[str, ...] = ()


def _parse_slot_spec(raw: Any, slot_name: str, path: Path) -> SlotSpec:
    if not isinstance(raw, dict):
        raise ManifestError(path, f"[slots].{slot_name} must be a table")
    kind = str(raw.get("kind", "prose"))
    try:
        kind_enum = SlotKind(kind)
    except ValueError as exc:
        raise ManifestError(
            path,
            f"[slots].{slot_name}.kind must be one of {[k.value for k in SlotKind]}; got {kind!r}",
        ) from exc
    choices_raw = raw.get("choices") or ()
    if kind_enum is SlotKind.CHOICE and not choices_raw:
        raise ManifestError(path, f"[slots].{slot_name}: kind='choice' requires `choices`")
    return SlotSpec(
        kind=kind,
        required=bool(raw.get("required", False)),
        default=raw.get("default"),
        choices=tuple(str(v) for v in choices_raw)
        if isinstance(choices_raw, (list, tuple))
        else (),
    )


class ApplicationSpec(Struct, frozen=True):
    name: str
    description: str
    runs: str
    inputs_schema: dict[str, Any]
    output_kind: str
    default_bundle: str | None
    slots: dict[str, "SlotSpec"]


_REQUIRED_TOP_LEVEL_KEYS = frozenset({"name", "description", "runs"})


def _parse_one(path: Path) -> ApplicationSpec:
    try:
        raw = tomllib.loads(path.read_text(encoding="utf-8"))
    except tomllib.TOMLDecodeError as exc:
        raise ManifestError(path, f"TOML parse failed: {exc}") from exc
    except OSError as exc:
        raise ManifestError(path, f"could not read: {exc}") from exc
    missing = _REQUIRED_TOP_LEVEL_KEYS - set(raw)
    if missing:
        raise ManifestError(path, f"missing top-level keys: {sorted(missing)}")
    name = raw["name"]
    if not isinstance(name, str) or not name:
        raise ManifestError(path, "`name` must be a non-empty string")
    runs = raw["runs"]
    try:
        ApplicationRuns(runs)
    except ValueError as exc:
        raise ManifestError(
            path,
            f"`runs` must be one of {[r.value for r in ApplicationRuns]}; got {runs!r}",
        ) from exc
    inputs_schema = raw.get("inputs", {})
    if not isinstance(inputs_schema, dict):
        raise ManifestError(path, "`[inputs]` must be a table")
    output_block = raw.get("output", {})
    if not isinstance(output_block, dict):
        raise ManifestError(path, "`[output]` must be a table")
    output_kind = str(output_block.get("kind", "text"))
    default_bundle = raw.get("default_bundle")
    if default_bundle is not None and not isinstance(default_bundle, str):
        raise ManifestError(path, "`default_bundle` must be a string or absent")
    slots_raw = raw.get("slots", {})
    if not isinstance(slots_raw, dict):
        raise ManifestError(path, "`[slots]` must be a table")
    slots = {name: _parse_slot_spec(spec, name, path) for name, spec in slots_raw.items()}
    return ApplicationSpec(
        name=name,
        description=str(raw["description"]),
        runs=runs,
        inputs_schema=inputs_schema,
        output_kind=output_kind,
        default_bundle=default_bundle,
        slots=slots,
    )


def load_manifests(
    root: Path | None = None, *, on_error: str = "skip"
) -> dict[str, ApplicationSpec]:
    if root is not None:
        return {spec.name: spec for _, spec in _scan(root, on_error=on_error)}

    entries: list[tuple[Path, ApplicationSpec]] = []
    previous_roots: dict[str, Path] = {}
    for package in ("launch", "substrate.examples"):
        with as_file(files(package).joinpath("manifests")) as manifest_root:
            scanned = list(_scan(manifest_root, on_error=on_error))
            for path, spec in scanned:
                if spec.name in previous_roots:
                    raise ManifestError(
                        path,
                        f"duplicate application name {spec.name!r} also declared at "
                        f"{previous_roots[spec.name]}",
                    )
            previous_roots.update((spec.name, path) for path, spec in scanned)
            entries.extend(scanned)

    return {spec.name: spec for _, spec in sorted(entries, key=lambda entry: entry[0].name)}


def _scan(root: Path, *, on_error: str) -> Iterator[tuple[Path, ApplicationSpec]]:
    if not root.is_dir():
        return
    for manifest_path in sorted(root.glob("*.manifest.toml")):
        try:
            spec = _parse_one(manifest_path)
        except ManifestError:
            if on_error == "raise":
                raise
            continue
        yield manifest_path, spec


class ApplicationCatalog:
    def __init__(self) -> None:
        self._specs: dict[str, ApplicationSpec] = {}

    def load(
        self, root: Path | None = None, *, on_error: str = "skip"
    ) -> dict[str, ApplicationSpec]:
        self._specs = load_manifests(root, on_error=on_error)
        return self._specs

    def specs(self) -> dict[str, ApplicationSpec]:
        return self._specs


def spec_to_wire(spec: ApplicationSpec) -> dict[str, Any]:
    return {
        "name": spec.name,
        "description": spec.description,
        "runs": spec.runs,
        "inputs_schema": spec.inputs_schema,
        "output_kind": spec.output_kind,
    }


__all__ = [
    "ApplicationRuns",
    "ApplicationSpec",
    "ManifestError",
    "SlotKind",
    "SlotSpec",
    "load_manifests",
    "spec_to_wire",
]
