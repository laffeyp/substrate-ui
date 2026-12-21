# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""A driver that answers each prompt with the next reply it was given."""

from __future__ import annotations

from collections.abc import Iterable

from substrate_testing.responders import plain_respond_to


class ScriptedReplies:
    name = "scripted"
    respond = plain_respond_to

    def __init__(self, replies: Iterable[str]) -> None:
        self._model = "Scripted"
        self._replies = iter(replies)

    def _reply(self, _prompt: str) -> str:
        return next(self._replies)
