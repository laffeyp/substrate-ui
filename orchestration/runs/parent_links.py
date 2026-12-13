# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The tree of sessions by parent link: a session's children, its ancestors, all its descendants and
the size of its tree."""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from typing import Protocol


class HasParentLink(Protocol):
    @property
    def session_id(self) -> str: ...

    @property
    def composite_of(self) -> str | None: ...


def list_children[Manifest: HasParentLink](
    manifests: Iterable[Manifest], parent_id: str
) -> list[Manifest]:
    return [m for m in manifests if m.composite_of == parent_id]


def descendants[Manifest: HasParentLink](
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


def ancestors[Manifest: HasParentLink](manifests: Sequence[Manifest], session_id: str) -> list[str]:
    by_id = {m.session_id: m for m in manifests}
    out: list[str] = []
    m = by_id.get(session_id)
    while m is not None and m.composite_of and m.composite_of not in out:
        out.append(m.composite_of)
        m = by_id.get(m.composite_of)
    return out


def tree_size[Manifest: HasParentLink](manifests: Sequence[Manifest], session_id: str) -> int:
    top = ([session_id, *ancestors(manifests, session_id)])[-1]
    return len(descendants(manifests, top))
