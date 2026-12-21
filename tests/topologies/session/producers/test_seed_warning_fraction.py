# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Defect: the seed warning fires above a fixed 0.6 of the window, not above the config's headroom
fraction."""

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


def _window_for(share: float) -> int:
    return int(SEED_TOKENS / share)


def _warning(workspace: Path, headroom_fraction: float, share: float) -> SessionWarning | None:
    config = session_config(
        driver=DeterministicResponder("x"),
        driver_context_tokens=_window_for(share),
        driver_headroom_frac=headroom_fraction,
        seed=SEED,
        tools={},
        session_id="sess-seed",
        workspace_path=str(workspace),
    )
    return seed_warning_of(config, session_facts(config))


def test_a_seed_at_seventy_percent_of_the_window_is_quiet_under_a_headroom_of_eighty_percent(
    tmp_path: Path,
) -> None:
    assert _warning(tmp_path, 0.8, 0.7) is None


def test_a_seed_at_fifty_five_percent_of_the_window_warns_under_a_headroom_of_fifty_percent(
    tmp_path: Path,
) -> None:
    warning = _warning(tmp_path, 0.5, 0.55)
    assert warning is not None
    assert warning.kind == SessionWarningKind.SEED_ALONE_EXCEEDS
    assert warning.seed_tokens == SEED_TOKENS


def test_the_default_headroom_still_warns_above_sixty_percent(tmp_path: Path) -> None:
    assert _warning(tmp_path, 0.6, 0.7) is not None
