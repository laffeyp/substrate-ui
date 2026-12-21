# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Refuses a name of a bundle, a role or a skill that would reach outside the folder it is looked up
in: each must name one entry there, so it holds no separator and no `..`."""

from __future__ import annotations

import re

_COMPONENT = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")


def check_path_component(kind: str, name: str) -> str:
    if not isinstance(name, str) or not _COMPONENT.fullmatch(name) or ".." in name:
        raise ValueError(f"{kind} name {name!r} is not a plain name (letters, digits, . _ -)")
    return name


__all__ = ["check_path_component"]
