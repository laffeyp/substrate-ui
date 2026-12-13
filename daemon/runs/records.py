# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The bundle index, until the bundles card moves it."""

from __future__ import annotations

from substrate_boundary import api


def bundles_index() -> list[dict[str, object]]:
    list_bundles = api.list_bundles

    out: list[dict[str, object]] = []
    for b in list_bundles():
        prose_slots = [b.methodology, b.style, b.per_turn]
        slot_count = sum(1 for slot in prose_slots if slot)
        out.append(
            {
                "name": b.name,
                "description": b.description,
                "tools_enabled": list(b.tools_enabled),
                "slot_count": slot_count,
            }
        )
    return out
