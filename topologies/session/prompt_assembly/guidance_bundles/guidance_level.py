# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Guidance levels (session vocabulary § R; sprints K278, K288) and each model class's default.

The four guidance levels are four bundles: `harness` (Substrate's loop rules only), `standard-low`,
`standard-medium` and `standard` (high). A harness agent and a large model default to the high
level, a medium model to the medium level, a small model to the low level. The operator can choose
any level for any model; the class gives only the default.
"""

from __future__ import annotations

from enum import StrEnum

from topologies.session.model_drivers.model_class import HARNESS_AGENT
from topologies.session.model_drivers.model_class import LARGE
from topologies.session.model_drivers.model_class import MEDIUM
from topologies.session.model_drivers.model_class import SMALL


class GuidanceLevel(StrEnum):
    HARNESS = "harness"
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"


LEVEL_BUNDLES: dict[GuidanceLevel, str] = {
    GuidanceLevel.HARNESS: "harness",
    GuidanceLevel.LOW: "standard-low",
    GuidanceLevel.MEDIUM: "standard-medium",
    GuidanceLevel.HIGH: "standard",
}
_CLASS_LEVELS: dict[str, GuidanceLevel] = {
    HARNESS_AGENT: GuidanceLevel.HIGH,
    LARGE: GuidanceLevel.HIGH,
    MEDIUM: GuidanceLevel.MEDIUM,
    SMALL: GuidanceLevel.LOW,
}


def guidance_level(model_class: str) -> GuidanceLevel:
    return _CLASS_LEVELS.get(model_class, GuidanceLevel.HIGH)


def guidance_bundle(level: str) -> str:
    return LEVEL_BUNDLES[GuidanceLevel(level)]


__all__ = ["LEVEL_BUNDLES", "GuidanceLevel", "guidance_bundle", "guidance_level"]
