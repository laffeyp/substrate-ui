# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Checks that the seed warning is written exactly when the seed passes the context window less the
maximum output tokens."""

from __future__ import annotations

from pathlib import Path

from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate_language_models.token_count import count_tokens
from topologies.session.producers.registrations import seed_warning_of
from topologies.session.triggers.inputs import session_facts
from topologies.session.events import SessionWarning
from topologies.session.session_vocabulary.kinds import SessionWarningKind

from support.session_build import session_config
from support.text import varied_text

SEED = varied_text(4000)
SEED_TOKENS = count_tokens(SEED)
MAX_OUTPUT_TOKENS = 500


def _warning(workspace: Path, limit: int) -> SessionWarning | None:
    config = session_config(
        driver=DeterministicResponder("x"),
        context_window=limit + MAX_OUTPUT_TOKENS,
        max_output_tokens=MAX_OUTPUT_TOKENS,
        seed=SEED,
        tools={},
        session_id="sess-seed",
        workspace_path=str(workspace),
    )
    return seed_warning_of(config, session_facts(config))


def test_a_seed_that_fits_the_window_less_the_reply_is_quiet(tmp_path: Path) -> None:
    assert _warning(tmp_path, SEED_TOKENS) is None


def test_a_seed_that_passes_the_window_less_the_reply_warns(tmp_path: Path) -> None:
    warning = _warning(tmp_path, SEED_TOKENS - 1)
    assert warning is not None
    assert warning.kind == SessionWarningKind.SEED_ALONE_EXCEEDS
    assert warning.seed_tokens == SEED_TOKENS
