# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Compare the app's readability measures with those of textstat on 600 recorded replies.

It prints how far the two dictionaries agree on the syllables of the words both hold, and the
difference in Flesch reading ease for each reply; docs/language/measures.md holds the result. It is
no test: textstat downloads a dictionary at its first use. textstat is no dependency of the project
either, because its wheel installs a package named `tests`, which hides this repository's. Run:

    uv run --with textstat==0.7.13 python scripts/archive/language_crosscheck_textstat.py
"""

from __future__ import annotations

import statistics
import sys
import warnings
from pathlib import Path

import textstat
from textstat.backend.utils._get_cmudict import get_cmudict

from utils import replies_by_model

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from topologies.session.language_analysis.text_measurement import parse, words
from topologies.session.language_analysis.text_measurement.measures import (
    known_syllables,
    readability,
)


def vowel_count(pronunciation: list[str]) -> int:
    return sum(sound[-1].isdigit() for sound in pronunciation)


def dictionaries_line() -> str:
    theirs, ours = get_cmudict("en_US") or {}, known_syllables()
    shared = [word for word in theirs if word in ours]
    same = sum(ours[word] == vowel_count(theirs[word][0]) for word in shared)
    return (
        f"dictionaries: ours {len(ours)}, NLTK {len(theirs)}, "
        f"shared {len(shared)}, same count {same}"
    )


def flesch_difference(text: str) -> float:
    parsed = parse(text)
    ours = readability(words(parsed), len(parsed.sentences))["flesch_reading_ease"]
    return ours - textstat.flesch_reading_ease(text)


def flesch_line(replies: list[str]) -> str:
    differences = [flesch_difference(text) for text in replies]
    low, _, high = statistics.quantiles(differences, n=4)
    return (
        f"flesch, ours - textstat over {len(differences)} replies: "
        f"median {statistics.median(differences):.2f}, quartiles {low:.2f} / {high:.2f}, "
        f"range {min(differences):.2f} to {max(differences):.2f}"
    )


def main() -> None:
    warnings.filterwarnings("ignore")
    replies = [text for texts in replies_by_model() for text in texts]
    print(dictionaries_line())
    print(flesch_line(replies))


if __name__ == "__main__":
    main()
