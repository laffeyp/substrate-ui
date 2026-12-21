# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Every measure of one text, with the parameters, the preprocessing and the versions of the word
lists it was computed under, so that a stored value names all that computing it again needs."""

from __future__ import annotations

import hashlib
import json
import zlib
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import asdict, dataclass
from functools import cache
from typing import Any, Final

from topologies.session.language_analysis.text_measurement import measures as m
from topologies.session.language_analysis.text_measurement.lexicon import CONTRACTIONS
from topologies.session.language_analysis.text_measurement.lexicon import LIWC2007
from topologies.session.language_analysis.text_measurement.lexicon import LexiconIndex
from topologies.session.language_analysis.text_measurement.lexicon import Matcher
from topologies.session.language_analysis.text_measurement.lexicon import is_contraction
from topologies.session.language_analysis.text_measurement.lexicon import load
from topologies.session.language_analysis.text_measurement.lexicon import provenance
from topologies.session.language_analysis.text_measurement.lexicon import word_runs
from topologies.session.language_analysis.text_measurement.text import PREPROCESSING
from topologies.session.language_analysis.text_measurement.text import Parsed
from topologies.session.language_analysis.text_measurement.text import TokenKind
from topologies.session.language_analysis.text_measurement.text import parse
from topologies.session.language_analysis.text_measurement.text import words

LIBRARY_VERSION: Final = "0.2.1"

RATES: Final[dict[str, tuple[str, tuple[str, ...]]]] = {
    "kobak_style": ("kobak_style_2024", ("words",)),
    "kobak_style_rare": ("kobak_style_2024_rare", ("words",)),
    "hedges_hyland": ("hedges_hyland_2005", ("terms",)),
    "hedges_ulinski": ("hedges_ulinski_2019", ("relational", "propositional")),
    "hedges_ulinski_with_forms": ("hedges_ulinski_2019", ("relational", "propositional", "added")),
    "boosters_hyland": ("boosters_hyland_2005", ("terms",)),
    "amplifier_boosters": ("amplifiers_alshaar_2017", ("boosters",)),
    "amplifier_maximizers": ("amplifiers_alshaar_2017", ("maximizers",)),
    "padding_restatement": ("padding", ("restatement",)),
    "padding_background": ("padding", ("background",)),
    "padding_closing_summary": ("padding", ("closing_summary",)),
    "padding_offer_of_more": ("padding", ("offer_of_more",)),
}
LIWC_CATEGORIES: Final = (
    "function_words",
    "personal_pronouns",
    "impersonal_pronouns",
    "articles",
    "conjunctions",
    "prepositions",
    "auxiliary_verbs",
    "high_frequency_adverbs",
    "negations",
    "quantifiers",
    "first_singular",
    "first_plural",
    "second_person",
    "third_singular",
    "third_plural",
    "tentative",
    "certainty",
    "positive_emotion",
    "swear_words",
    "assent",
    "nonfluencies",
    "fillers",
)
OPENING: Final = ("padding_restatement", "padding_background")
CLOSING: Final = ("padding_closing_summary", "padding_offer_of_more")


@dataclass(frozen=True, slots=True)
class Params:
    mattr_window: int = 100
    mtld_threshold: float = 0.72
    hdd_draws: int = 42
    zipf_xmin: int = 1
    heaps_points: int = 20
    heaps_start: int = 10
    ngram: int = 3
    burst_min_occurrences: int = m.MIN_OCCURRENCES_BURSTINESS
    zlib_level: int = m.ZLIB_LEVEL
    padding_edge_sentences: int = 2


@dataclass(frozen=True, slots=True)
class Instrument:
    params: dict[str, Any]
    minimums: dict[str, int]
    lexicons: dict[str, str]
    compressor: str

    @property
    def sha256(self) -> str:
        text = json.dumps(asdict(self), sort_keys=True, separators=(",", ":"), ensure_ascii=False)
        return hashlib.sha256(text.encode("utf-8")).hexdigest()


@dataclass(frozen=True, slots=True)
class Profile:
    library: str
    preprocessing: str
    instrument: Instrument
    measures: dict[str, float | None]
    partials: dict[str, Any]

    @property
    def instrument_sha256(self) -> str:
        return self.instrument.sha256

    def provenance(self) -> dict[str, Any]:
        return {
            "library": self.library,
            "preprocessing": self.preprocessing,
            "instrument_sha256": self.instrument_sha256,
            **asdict(self.instrument),
        }


@cache
def _matchers() -> dict[str, Matcher]:
    out = {name: load(lex).matcher(*keys) for name, (lex, keys) in RATES.items()}
    liwc = load(LIWC2007)
    out.update({f"liwc_{c}": liwc.matcher(c) for c in LIWC_CATEGORIES})
    return out


@cache
def _index() -> LexiconIndex:
    return LexiconIndex(_matchers())


@cache
def _padding_index() -> LexiconIndex:
    return LexiconIndex({n: _matchers()[n] for n in OPENING + CLOSING})


def lexicon_names() -> list[str]:
    return sorted({lex for lex, _ in RATES.values()} | {LIWC2007, CONTRACTIONS})


def _prefixed(prefix: str, values: Mapping[str, float | None]) -> dict[str, float | None]:
    return {f"{prefix}_{name}": value for name, value in values.items()}


def _unless_below(
    minimum: int, size: int, values: dict[str, float | None]
) -> dict[str, float | None]:
    return values if size >= minimum else dict.fromkeys(values)


def _lexicon_counts(
    parsed: Parsed, runs: list[list[str]], frequencies: Counter[str], edge: int
) -> dict[str, int]:
    opening = _padding_index().count(word_runs(parsed.sentences[:edge]))
    closing = _padding_index().count(word_runs(parsed.sentences[-edge:]))
    return {
        **_index().count(runs),
        CONTRACTIONS: sum(count for word, count in frequencies.items() if is_contraction(word)),
        **{f"{name}_opening": opening[name] for name in OPENING},
        **{f"{name}_closing": closing[name] for name in CLOSING},
    }


def _vocabulary_measures(text_words: Sequence[str], settings: Params) -> dict[str, float | None]:
    count = len(text_words)
    zipf = m.zipf(text_words, settings.zipf_xmin)
    heaps = m.heaps(text_words, settings.heaps_points, settings.heaps_start)
    return {
        "ttr": m.ttr(text_words),
        "mattr": m.mattr(text_words, settings.mattr_window),
        "mtld": (
            m.mtld(text_words, settings.mtld_threshold) if count >= m.MIN_WORDS_MTLD else None
        ),
        "hdd": m.hdd(text_words, settings.hdd_draws),
        **_prefixed("zipf", _unless_below(m.MIN_WORDS_ZIPF, count, zipf)),
        **_prefixed("heaps", _unless_below(m.MIN_WORDS_HEAPS, count, heaps)),
        "entropy": m.entropy(text_words) if count >= m.MIN_WORDS_ENTROPY else None,
    }


def _instrument(settings: Params) -> Instrument:
    return Instrument(
        params=asdict(settings),
        minimums=dict(m.MINIMUMS),
        lexicons=provenance(lexicon_names()),
        compressor=f"zlib {zlib.ZLIB_VERSION}",
    )


def profile(text: str, params: Params | None = None, parsed: Parsed | None = None) -> Profile:
    settings = params or Params()
    split = parsed or parse(text)
    text_words = words(split)
    count = len(text_words)
    runs = word_runs(split.units)
    frequencies = Counter(text_words)
    lexicon = _lexicon_counts(split, runs, frequencies, settings.padding_edge_sentences)
    lengths = [
        sum(1 for token in sentence if token.kind is TokenKind.WORD) for sentence in split.sentences
    ]
    long_enough = len(lengths) >= m.MIN_SENTENCES_DFA
    burstiness = m.burstiness(text_words, settings.burst_min_occurrences)
    return Profile(
        library=LIBRARY_VERSION,
        preprocessing=PREPROCESSING,
        instrument=_instrument(settings),
        measures={
            "tokens": len(split.tokens),
            "words": count,
            "sentences": len(split.sentences),
            "paragraphs": split.format.paragraphs,
            **_prefixed("sentence_length", m.rhythm(lengths)),
            **_vocabulary_measures(text_words, settings),
            "compression_ratio": m.compression_ratio(text, settings.zlib_level),
            "repeated_ngram_rate": m.repeated_ngram_rate(runs, settings.ngram),
            **_prefixed("burstiness", burstiness),
            "dfa_alpha": m.dfa([float(length) for length in lengths]) if long_enough else None,
            **_prefixed("format", m.format_rates(split.format, count)),
            **m.readability(text_words, len(split.sentences)),
            **{
                f"rate_{name}": 1000 * found / count if count else None
                for name, found in lexicon.items()
            },
        },
        partials={
            "freq": dict(frequencies),
            "sentence_lengths": lengths,
            "lexicon": lexicon,
            "format": asdict(split.format),
        },
    )
