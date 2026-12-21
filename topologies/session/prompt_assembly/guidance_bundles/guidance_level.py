# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The levels of guidance a session can have, the bundle of each, and the level each class of model
starts from; a person can choose any level for any model."""

from __future__ import annotations

from enum import StrEnum

from topologies.session.model_drivers.model_class import ModelClass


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
    ModelClass.HARNESS_AGENT: GuidanceLevel.HIGH,
    ModelClass.LARGE: GuidanceLevel.HIGH,
    ModelClass.MEDIUM: GuidanceLevel.MEDIUM,
    ModelClass.SMALL: GuidanceLevel.LOW,
}


def guidance_level(model_class: str) -> GuidanceLevel:
    return _CLASS_LEVELS.get(model_class, GuidanceLevel.HIGH)


def guidance_bundle(level: str) -> str:
    return LEVEL_BUNDLES[GuidanceLevel(level)]


__all__ = ["LEVEL_BUNDLES", "GuidanceLevel", "guidance_bundle", "guidance_level"]
