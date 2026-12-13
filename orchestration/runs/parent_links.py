# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The tree of sessions by parent link: a session's children and all its descendants."""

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
