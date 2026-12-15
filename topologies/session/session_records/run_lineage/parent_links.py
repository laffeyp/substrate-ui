# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The tree of run records by parent link: children, ancestors, descendants and tree size."""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from typing import Protocol

from topologies.session.session_records.run_lineage.run_record import ParentLink
from topologies.session.session_records.run_lineage.run_record import RunRecord


class HasRunRecord(Protocol):
    @property
    def session_id(self) -> str: ...

    @property
    def run_record(self) -> RunRecord: ...


def list_children[Manifest: HasRunRecord](
    manifests: Iterable[Manifest], parent_id: str
) -> list[Manifest]:
    link = ParentLink(parent_id)
    return [m for m in manifests if m.run_record.parent == link]


def descendants[Manifest: HasRunRecord](
    manifests: Sequence[Manifest], parent_id: str
) -> list[Manifest]:
    out: list[Manifest] = []
    seen = {parent_id}

    def walk(pid: str) -> None:
        for child in list_children(manifests, pid):
            if child.session_id in seen:
                continue
            seen.add(child.session_id)
            walk(child.session_id)
            out.append(child)

    walk(parent_id)
    return out


def ancestors[Manifest: HasRunRecord](manifests: Sequence[Manifest], session_id: str) -> list[str]:
    by_id = {m.session_id: m for m in manifests}
    out: list[str] = []
    m = by_id.get(session_id)
    while m is not None:
        link = m.run_record.parent
        if link is None or not link.session_id or link.session_id in out:
            break
        out.append(link.session_id)
        m = by_id.get(link.session_id)
    return out


def tree_size[Manifest: HasRunRecord](manifests: Sequence[Manifest], session_id: str) -> int:
    top = ([session_id, *ancestors(manifests, session_id)])[-1]
    return len(descendants(manifests, top))
