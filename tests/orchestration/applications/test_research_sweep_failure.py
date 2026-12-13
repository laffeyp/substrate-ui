# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The research_sweep reader, critic and synthesizer bodies: the event sequence each yields when its
model call raises, and when it succeeds. A failing call yields no ModelUsage, because the usage
yield sits after a successful `respond`; the failure is named by `type(exc).__name__`.
"""

from __future__ import annotations

from substrate.agents.deterministic_responder import DeterministicResponder
from substrate.agents.model_call import ModelUsage
from support.model_call_stubs import USAGE, Raises, Says, drain

from orchestration.applications.research_sweep import (
    Finding,
    Gaps,
    Synthesis,
    research_sweep_topology,
)


def _body(kind: str, responder: object):
    responders = {
        name: DeterministicResponder(seed=0) for name in ("reader", "critic", "synthesizer")
    }
    responders[kind] = responder
    topology = research_sweep_topology("q", [("a.md", "text")], **responders)
    return next(producer for producer in topology.producers if producer.kind == kind).body


_READ = {"index": 4, "source": "a.md", "content": "text"}
_FINDINGS = {"findings": [{"index": 0, "source": "a.md", "note": "n"}], "gaps": "g"}


def test_failing_reader_yields_only_the_failure_finding() -> None:
    events = drain(_body("reader", Raises()), _READ)
    assert events == [Finding(index=4, source="a.md", note="(read failed: RuntimeError)")]
    assert not any(isinstance(e, ModelUsage) for e in events)


def test_succeeding_reader_yields_usage_then_finding() -> None:
    events = drain(_body("reader", Says("  ok ")), _READ)
    assert events == [USAGE, Finding(index=4, source="a.md", note="ok")]


def test_failing_critic_yields_only_the_failure_gaps() -> None:
    events = drain(_body("critic", Raises()), _FINDINGS)
    assert events == [Gaps(note="(critic failed: RuntimeError)")]
    assert not any(isinstance(e, ModelUsage) for e in events)


def test_succeeding_critic_yields_usage_then_gaps() -> None:
    assert drain(_body("critic", Says("missing x")), _FINDINGS) == [
        USAGE,
        Gaps(note="missing x"),
    ]


def test_failing_synthesizer_yields_only_the_failure_synthesis() -> None:
    events = drain(_body("synthesizer", Raises()), _FINDINGS)
    assert events == [Synthesis(text="(synthesis failed: RuntimeError)")]
    assert not any(isinstance(e, ModelUsage) for e in events)


def test_succeeding_synthesizer_yields_usage_then_synthesis() -> None:
    assert drain(_body("synthesizer", Says("answer")), _FINDINGS) == [
        USAGE,
        Synthesis(text="answer"),
    ]
