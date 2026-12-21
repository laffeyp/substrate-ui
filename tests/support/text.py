# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Text of a given length whose words vary, so that it counts as many tokens as a prompt of that
length."""

from __future__ import annotations

import re

ATTRIBUTION = re.compile(r"co-authored-by|generated with|noreply@anthropic|noreply@openai", re.I)

_WORDS = (
    "the record holds every event the session writes and the window counts each turn before "
    "it sends the prompt to the model which reads tool output files replies and messages"
).split()


def varied_text(n_chars: int) -> str:
    out: list[str] = []
    size = 0
    i = 0
    while size < n_chars:
        word = f"{_WORDS[i % len(_WORDS)]}{i % 97}"
        out.append(word)
        size += len(word) + 1
        i += 1
    return " ".join(out)[:n_chars]
