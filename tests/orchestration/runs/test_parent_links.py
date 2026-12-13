# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Children and descendants read from the manifests they are given: deepest first, cycles cut."""

from __future__ import annotations

from dataclasses import dataclass

from orchestration.runs.parent_links import descendants, list_children


@dataclass(frozen=True)
class Node:
    session_id: str
    composite_of: str | None = None


TREE = [
    Node("root"),
    Node("a", "root"),
    Node("b", "root"),
    Node("c", "a"),
    Node("d", "c"),
    Node("elsewhere"),
]


def ids(nodes: list[Node]) -> list[str]:
    return [node.session_id for node in nodes]


def test_children_are_the_manifests_naming_the_parent() -> None:
    assert ids(list_children(TREE, "root")) == ["a", "b"]
    assert ids(list_children(TREE, "a")) == ["c"]
    assert list_children(TREE, "d") == []


def test_descendants_come_deepest_first() -> None:
    assert ids(descendants(TREE, "root")) == ["d", "c", "a", "b"]


def test_an_unknown_parent_has_no_descendants() -> None:
    assert descendants(TREE, "missing") == []


def test_a_cycle_is_walked_once_and_never_returns_the_start() -> None:
    cycle = [Node("x", "y"), Node("y", "x")]
    assert ids(descendants(cycle, "x")) == ["y"]
