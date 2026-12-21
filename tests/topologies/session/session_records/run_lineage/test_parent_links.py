# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Children, ancestors, descendants and tree size read from the manifests they are given: deepest
first, cycles cut."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from topologies.session.session_records.run_lineage.parent_links import ancestors
from topologies.session.session_records.run_lineage.parent_links import descendants
from topologies.session.session_records.run_lineage.parent_links import list_children
from topologies.session.session_records.run_lineage.parent_links import tree_size
from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.session_records.run_lineage.run_record import RunRecord


@dataclass(frozen=True)
class Node:
    session_id: str
    parent_id: str | None = None

    @property
    def run_record(self) -> RunRecord:
        link = ParentLink(self.parent_id) if self.parent_id is not None else None
        return RunRecord(Path(self.session_id), link)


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


def test_ancestors_run_from_the_parent_to_the_topmost() -> None:
    assert ancestors(TREE, "d") == ["c", "a", "root"]
    assert ancestors(TREE, "root") == []
    assert ancestors(TREE, "missing") == []


def test_ancestors_stop_at_a_cycle() -> None:
    cycle = [Node("x", "y"), Node("y", "x")]
    assert ancestors(cycle, "x") == ["y", "x"]


def test_the_tree_size_counts_every_descendant_of_the_topmost_ancestor() -> None:
    assert tree_size(TREE, "d") == 4
    assert tree_size(TREE, "root") == 4
    assert tree_size(TREE, "elsewhere") == 0
