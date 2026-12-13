# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The steps two recordings disagree on, each named by scene and step label with the first place its
two values part and what each held there."""

from __future__ import annotations

import json
from typing import Any

SHOWN_CHARACTERS = 240


def first_difference(first: Any, second: Any, path: str = "") -> tuple[str, Any, Any] | None:
    if isinstance(first, dict) and isinstance(second, dict):
        for key in sorted(set(first) | set(second)):
            found = first_difference(
                first.get(key, "<absent>"), second.get(key, "<absent>"), f"{path}/{key}"
            )
            if found:
                return found
        return None
    if isinstance(first, list) and isinstance(second, list):
        for index in range(max(len(first), len(second))):
            left = first[index] if index < len(first) else "<absent>"
            right = second[index] if index < len(second) else "<absent>"
            found = first_difference(left, right, f"{path}[{index}]")
            if found:
                return found
        return None
    return None if first == second else (path or "/", first, second)


def shown(value: Any) -> str:
    text = json.dumps(value, sort_keys=True)
    return text if len(text) <= SHOWN_CHARACTERS else text[:SHOWN_CHARACTERS] + "..."


def step_lines(scene: str, first: list[list[Any]], second: list[list[Any]]) -> list[str]:
    left, right = dict(first), dict(second)
    lines: list[str] = []
    for label in [*left, *(label for label in right if label not in left)]:
        found = first_difference(
            left.get(label, "<no such step>"), right.get(label, "<no such step>")
        )
        if found:
            where, one, other = found
            lines.append(
                f"{scene} | {label} | at {where}\n    A: {shown(one)}\n    B: {shown(other)}"
            )
    if list(left) != list(right) and not lines:
        lines.append(f"{scene} | the steps run in another order")
    return lines


def differences(first: dict[str, Any], second: dict[str, Any]) -> list[str]:
    lines: list[str] = []
    for scene in sorted(set(first) | set(second)):
        if scene not in first or scene not in second:
            lines.append(f"{scene} | played in one checkout only")
            continue
        for side, played in (("A", first[scene]), ("B", second[scene])):
            if played["failed"]:
                lines.append(f"{scene} | did not play in {side}: {played['failed']}")
        lines += step_lines(scene, first[scene]["steps"], second[scene]["steps"])
    return lines
