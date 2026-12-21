# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that each family of Claude's models defaults to its current one."""

from __future__ import annotations

from topologies.session.model_drivers import cli_catalog


def test_the_claude_catalog_defaults_to_the_current_models() -> None:
    families = {family.id: family for family in cli_catalog.KNOWN_CLI_ADAPTERS["claude"].versions}
    for family, model in (("opus", "claude-opus-5-5"), ("sonnet", "claude-sonnet-5-5")):
        pin = families[family].pin(families[family].default_pin)
        assert pin is not None and pin.flag == ("--model", model)
