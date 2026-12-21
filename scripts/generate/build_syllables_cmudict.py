# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Write the table of syllables that the readability measures read.

The words come from the Carnegie Mellon University Pronouncing Dictionary, through the `cmudict`
package. A word's syllables are the vowels of its first pronunciation, the phones that carry a
stress digit, which is the count textstat uses. A word the table lacks falls back to the rule of
vowel groups in the session's text measures.

Usage: build_syllables_cmudict.py <out_file.tsv.gz>
"""

from __future__ import annotations

import gzip
import importlib.metadata
import sys
from pathlib import Path

import cmudict


def syllables(pronunciation: list[str]) -> int:
    return sum(1 for phone in pronunciation if phone[-1].isdigit())


def syllable_rows(pronunciations: dict[str, list[list[str]]]) -> list[tuple[str, int]]:
    return sorted((word, syllables(known[0])) for word, known in pronunciations.items() if known)


def table_text(rows: list[tuple[str, int]], version: str) -> str:
    head = [
        f"# CMU Pronouncing Dictionary via the cmudict package {version}; syllables = stressed",
        "# vowels of the first pronunciation. Built by scripts/generate/build_syllables_cmudict.py.",
    ]
    return "\n".join([*head, *(f"{word}\t{count}" for word, count in rows)]) + "\n"


def write_compressed(path: Path, text: str) -> None:
    with path.open("wb") as raw, gzip.GzipFile(fileobj=raw, mode="wb", mtime=0) as packed:
        packed.write(text.encode("utf-8"))


def main(arguments: list[str]) -> int:
    version = importlib.metadata.version("cmudict")
    rows = syllable_rows(cmudict.dict())
    write_compressed(Path(arguments[1]), table_text(rows, version))
    print(f"syllables: {len(rows)} words, cmudict {version}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
