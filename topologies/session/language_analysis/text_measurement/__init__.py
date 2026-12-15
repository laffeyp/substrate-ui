# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Language measures: form and lexicon-lookup measures of the text in a Substrate session
(RESEARCH-2026-10-10-language-metrics-r4.md; sprints 302-304). Pure functions; nothing here
reads or writes a record."""

from topologies.session.language_analysis.text_measurement.profile import LIBRARY_VERSION
from topologies.session.language_analysis.text_measurement.profile import Instrument
from topologies.session.language_analysis.text_measurement.profile import Params
from topologies.session.language_analysis.text_measurement.profile import Profile
from topologies.session.language_analysis.text_measurement.profile import profile
from topologies.session.language_analysis.text_measurement.text import PREPROCESSING
from topologies.session.language_analysis.text_measurement.text import Parsed
from topologies.session.language_analysis.text_measurement.text import Token
from topologies.session.language_analysis.text_measurement.text import TokenKind
from topologies.session.language_analysis.text_measurement.text import parse
from topologies.session.language_analysis.text_measurement.text import words

__all__ = [
    "LIBRARY_VERSION",
    "PREPROCESSING",
    "Instrument",
    "Params",
    "Profile",
    "Parsed",
    "Token",
    "TokenKind",
    "parse",
    "profile",
    "words",
]
