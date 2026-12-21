# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The steps two recordings disagree on, each named by scene and step label with the first place its
two values part and what each held there."""

from __future__ import annotations

import difflib
import json
from typing import Any, TypedDict

SHOWN_CHARACTERS = 240


class Played(TypedDict):
    steps: list[list[Any]]
    seconds: float
    failed: str


def first_difference(
    first: object, second: object, path: str = ""
) -> tuple[str, object, object] | None:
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


def shown(value: object) -> str:
    text = json.dumps(value, sort_keys=True)
    return text if len(text) <= SHOWN_CHARACTERS else text[:SHOWN_CHARACTERS] + "..."


def row_lines(scene: str, label: str, first: list[Any], second: list[Any]) -> list[str]:
    left = [json.dumps(row, sort_keys=True) for row in first]
    right = [json.dumps(row, sort_keys=True) for row in second]
    lines: list[str] = []
    matcher = difflib.SequenceMatcher(a=left, b=right, autojunk=False)
    for kind, start_a, end_a, start_b, end_b in matcher.get_opcodes():
        if kind == "equal":
            continue
        paired = min(end_a - start_a, end_b - start_b) if kind == "replace" else 0
        for offset in range(paired):
            found = first_difference(first[start_a + offset], second[start_b + offset])
            where = found[0] if found else "/"
            lines.append(
                f"{scene} | {label} | row {start_a + offset} (B {start_b + offset}) differs at "
                f"{where}\n    A: {shown(first[start_a + offset])}"
                f"\n    B: {shown(second[start_b + offset])}"
            )
        for index in range(start_a + paired, end_a):
            lines.append(f"{scene} | {label} | row {index} only in A\n    A: {shown(first[index])}")
        for index in range(start_b + paired, end_b):
            lines.append(
                f"{scene} | {label} | row {index} only in B\n    B: {shown(second[index])}"
            )
    return lines


def step_lines(scene: str, first: list[list[Any]], second: list[list[Any]]) -> list[str]:
    left, right = dict(first), dict(second)
    lines: list[str] = []
    for label in [*left, *(label for label in right if label not in left)]:
        one, other = left.get(label), right.get(label)
        if isinstance(one, list) and isinstance(other, list):
            lines += row_lines(scene, label, one, other)
            continue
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


def differences(first: dict[str, Played], second: dict[str, Played]) -> list[str]:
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
