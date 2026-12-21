# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""K263: one `session_prompt` producer for every session-open prompt source.

Before: `role_fragment`, `bundle_methodology_fragment`, `bundle_personality_fragment`,
`tools_suite_fragment` and `parent_context_fragment` each ran as a producer, `session_warning`
and `fragment_error_warning` both emitted SessionWarning, and the opener was `session_open`. A
session with a role, the `session` bundle and tools wrote 22 envelopes before its first
UserMessage. The session's parent-context slice was a copy of delegate's extractor (lens F106).
"""

from __future__ import annotations

import asyncio
from pathlib import Path

from substrate import Initial, PRODUCER_COMPLETED, Runtime, read_record
from substrate_language_models.deterministic_responder import DeterministicResponder
from topologies.session.events import UserMessage
from topologies.session.topology import SessionTopology
from support.ci_session import calculator_ci_session
from topologies.session.session_vocabulary.kinds import SessionProducerKind
from topologies.session.session_inputs.input_producer import SESSION_INPUT
from substrate_tools.calculator import CALCULATOR

from support.text import varied_text
from support.session_build import session_config
from substrate import Topology


def _um(text: str, turn_index: int = 0) -> UserMessage:
    return UserMessage(text=text, turn_index=turn_index, assembled_prompt="", slash_source="chat")


def _topo(tmp_path: Path, **kw: object) -> Topology:
    return SessionTopology(
        config=session_config(
            driver=DeterministicResponder(seed=0),
            driver_context_tokens=8_192,
            seed="SEED",
            tools=dict(CALCULATOR),
            session_id="s263",
            workspace_path=str(tmp_path),
            role="reviewer",
            bundle="session",
            first_turn_user_message=_um("hello"),
            **kw,
        )
    )


def test_the_session_registers_nine_producer_kinds(tmp_path: Path) -> None:
    session = _topo(tmp_path)
    assert {producer.kind for producer in session.producers} == {
        "session_started",
        "model",
        "tool",
        "return",
        "session_end",
        "interrupt_fragment",
        SessionProducerKind.SESSION_PROMPT,
        SessionProducerKind.FIRST_MESSAGE,
        "skill_fragment",
        "session_input",
    }
    on_lifecycle = [
        trigger.id for trigger in session.triggers if PRODUCER_COMPLETED in trigger.kinds
    ]
    assert sorted(on_lifecycle) == [
        "first-message-on-session-prompt",
        "model-on-session-prompt-change",
        "model-on-skill-fragment",
        "skill-fragment-on-session-prompt-change",
    ]


def test_session_open_writes_thirteen_envelopes_and_keeps_each_source(tmp_path: Path) -> None:
    root = tmp_path / "rec"
    asyncio.run(Runtime(root).run(_topo(tmp_path), name="session"))
    envs = list(read_record(root))
    first = next(i for i, e in enumerate(envs) if e["kind"] == "UserMessage")
    assert first == 13, [e["kind"] for e in envs[:first]]
    started = [
        e["payload"]["producer"]["kind"]
        for e in envs[:first]
        if e["kind"] == "substrate.ProducerStarted"
    ]
    assert started == [
        "session_started",
        SessionProducerKind.SESSION_PROMPT,
        SessionProducerKind.FIRST_MESSAGE,
    ]
    fragments = [e["payload"] for e in envs if e["kind"] == "PromptFragment"]
    assert [(f["source"], f["precedence"]) for f in fragments] == [
        ("role", 0),
        ("bundle_methodology", 5),
        ("tools_suite", 20),
    ]
    composed = next(e["payload"] for e in envs if e["kind"] == "PromptComposed")
    frag_seqs = [e["seq"] for e in envs if e["kind"] == "PromptFragment"]
    assert sorted(composed["fragment_seqs"]) == frag_seqs


def test_a_large_seed_warns_from_the_session_prompt_before_the_first_message(
    tmp_path: Path,
) -> None:
    root = tmp_path / "rec"
    topo = SessionTopology(
        config=session_config(
            driver=DeterministicResponder(seed=0),
            seed=varied_text(20_000),
            tools={},
            session_id="s263w",
            workspace_path=str(tmp_path),
            first_turn_user_message=_um("hello"),
        )
    )
    asyncio.run(Runtime(root).run(topo, name="session"))
    domain = [e for e in read_record(root) if not e["kind"].startswith("substrate.")]
    assert [e["kind"] for e in domain[:3]] == ["SessionStarted", "SessionWarning", "UserMessage"]
    assert domain[1]["payload"]["kind"] == "seed_alone_exceeds"


def test_a_session_with_no_prompt_source_still_has_session_prompt(tmp_path: Path) -> None:
    topo = SessionTopology(
        config=session_config(
            driver=DeterministicResponder(seed=0),
            driver_context_tokens=8_192,
            seed="SEED",
            tools={},
            session_id="s263n",
            workspace_path=str(tmp_path),
            first_turn_user_message=_um("hello"),
        )
    )
    assert SessionProducerKind.SESSION_PROMPT in {producer.kind for producer in topo.producers}
    assert [initial.producer.kind for initial in topo.initial] == [
        SessionProducerKind.SESSION_PROMPT
    ]


def test_a_resume_writes_no_second_first_message(tmp_path: Path) -> None:
    root = tmp_path / "rec"
    asyncio.run(Runtime(root, persistent=True).run(_topo(tmp_path), name="session"))
    asyncio.run(
        Runtime(root, persistent=True).resume_with(
            _topo(tmp_path), Initial(SESSION_INPUT, _um("and again", 1))
        )
    )
    envs = list(read_record(root))
    assert [e["payload"]["text"] for e in envs if e["kind"] == "UserMessage"] == [
        "hello",
        "and again",
    ]
    assert sum(1 for e in envs if e["kind"] == "Returned") == 2


def test_the_parent_slice_takes_v03_replies_for_final_answer(tmp_path: Path) -> None:
    parent = tmp_path / "parent"
    asyncio.run(Runtime(parent).run(calculator_ci_session(turns=("what is 2+2", "/exit"))))
    replies = [
        e["seq"]
        for e in read_record(parent)
        if e["kind"] == "ModelReply" and e["payload"]["stop_reason"] != "tool_use"
    ]
    assert replies
    child = tmp_path / "child"
    asyncio.run(
        Runtime(child).run(
            calculator_ci_session(
                turns=("hi", "/exit"),
                session_id="s263c",
                parent_context={"parent_record_root": str(parent), "kinds": ["FinalAnswer"]},
            )
        )
    )
    frag = next(
        e["payload"]
        for e in read_record(child)
        if e["kind"] == "PromptFragment" and e["payload"]["source"] == "parent_context"
    )
    lines = [ln for ln in frag["text"].splitlines() if ln.startswith("[seq=")]
    assert [int(ln.split()[0][len("[seq=") :]) for ln in lines] == replies
