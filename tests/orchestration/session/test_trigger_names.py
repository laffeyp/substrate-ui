# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""K264: every session trigger is named `<what it starts>-on-<event>`.

Before: five patterns (`run-tool`, `continue`, `wrap-up`, `emit-interrupt-fragment`,
`advance-on-park`, `end-on-cap`, …), and `end-on-cap` ended the session with `reason=timeout`
for a cap that counts turns. Kind names sat beside their constants as raw strings (lens F096,
F103, F104).
"""

from __future__ import annotations

import re
from pathlib import Path

from substrate_language_models.deterministic_responder import DeterministicResponder
from substrate import Topology
from topologies.session.events import UserMessage
from topologies.session.topology_definition import session_topology
from support.ci_session import calculator_ci_session
from topologies.session.session_vocabulary.kinds import RUN_SESSION_TRIGGER_IDS
from topologies.session.session_vocabulary.kinds import LEGACY_SESSION_END_REASONS
from topologies.session.session_vocabulary.kinds import SESSION_TRIGGER_IDS
from topologies.session.session_vocabulary.kinds import SessionEndReason
from substrate.testing_support.calculator import CALCULATOR
from support.session_build import session_config

_FORM = re.compile(r"^[a-z]+(-[a-z]+)*-on-[a-z]+(-[a-z]+)*$")
_PACKAGE = Path(__file__).resolve().parents[3] / "topologies" / "session"
_NAMES = _PACKAGE / "vocabulary"


def _sources() -> list[Path]:
    return sorted(path for path in _PACKAGE.rglob("*.py") if _NAMES not in path.parents)


def _trigger_ids(topo: Topology) -> list[str]:
    return [trigger.id for trigger in topo.triggers]


def test_every_declared_trigger_id_has_the_form() -> None:
    bad = sorted(t for t in SESSION_TRIGGER_IDS if not _FORM.match(t))
    assert not bad, bad


def test_the_registered_triggers_are_the_declared_ones(tmp_path: Path) -> None:
    session = session_topology(
        config=session_config(
            driver=DeterministicResponder(seed=0),
            driver_context_tokens=8_192,
            seed="SEED",
            tools=dict(CALCULATOR),
            session_id="s264",
            workspace_path=str(tmp_path),
            role="reviewer",
            first_turn_user_message=UserMessage(
                text="hi", turn_index=0, assembled_prompt="", slash_source="chat"
            ),
            language=True,
        )
    )
    from topologies.session.build_and_review_runs.run_specification import RunSpec

    run = session_topology(
        config=session_config(
            driver=DeterministicResponder(seed=0),
            driver_context_tokens=8_192,
            seed="SEED",
            tools=dict(CALCULATOR),
            session_id="s264r",
            workspace_path=str(tmp_path),
            run=RunSpec(worktree=tmp_path, base="", first_message="hi"),
        )
    )
    ids = set(_trigger_ids(session)) | set(_trigger_ids(calculator_ci_session()))
    assert set(_trigger_ids(run)) - ids == set(RUN_SESSION_TRIGGER_IDS)
    ids |= set(_trigger_ids(run))
    ids.discard("session_started")
    assert ids == set(SESSION_TRIGGER_IDS)


def test_the_turn_cap_reason_names_turns_and_old_records_still_read() -> None:
    assert SessionEndReason.TURN_CAP == "turn_cap"
    assert LEGACY_SESSION_END_REASONS == {"timeout": "turn_cap"}
    assert "timeout" not in {r.value for r in SessionEndReason}


def test_the_scan_reads_every_folder_of_the_package() -> None:
    folders = {path.relative_to(_PACKAGE).parts[0] for path in _sources()}
    assert {
        "topology_definition.py",
        "producers",
        "triggers",
        "session_records",
        "language_analysis",
        "session_management",
        "session_tools",
    } <= folders


def test_no_raw_kind_literal_outside_the_vocabulary() -> None:
    kinds = (
        "ToolResult|ToolCall|FinalAnswer|PromptComposed|PromptFragment|InterruptRequested|Park"
        "|Returned|ModelReply|SessionEnded|SessionWarning|SessionStarted|TranscriptCompacted"
    )
    pattern = re.compile(rf'"({kinds})"')
    hits: list[str] = []
    for path in _sources():
        in_doc = False
        for n, line in enumerate(path.read_text().splitlines(), 1):
            stripped = line.strip()
            if stripped.count('"""') == 1:
                in_doc = not in_doc
                continue
            if in_doc or stripped.startswith(("#", '"""')) or re.fullmatch(r'"\w+",', stripped):
                continue
            if pattern.search(line.split("#")[0]):
                hits.append(f"{path.relative_to(_PACKAGE)}:{n}: {stripped}")
    assert not hits, hits
