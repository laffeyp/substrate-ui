# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The session's closed name sets: reasons, modes, streams, outcomes, kinds and ids, the program's
tool names, the MCP server's name and the launch variables a session's shell does not inherit."""

from __future__ import annotations

from enum import StrEnum
from typing import Final


class SessionEndReason(StrEnum):
    USER_EXIT = "user_exit"
    USER_END = "user_end"
    TURN_CAP = "turn_cap"
    DAEMON_SHUTDOWN = "daemon_shutdown"
    CALLER_STOP = "caller_stop"


class ParkReason(StrEnum):
    FINAL_ANSWER = "final_answer"
    MODEL_ERROR = "model_error"
    INTERRUPT = "interrupt"


class SessionWarningKind(StrEnum):
    SEED_ALONE_EXCEEDS = "seed_alone_exceeds"
    BUNDLE_CHANGED = "bundle_changed"
    FRAGMENT_SOURCE_FAILED = "fragment_source_failed"


END_ON_EXIT_SENTINEL: Final[str] = "/exit"


PROMPT_STRATEGY_MODEL_INPUT: Final[str] = "model_input"


COMPACTION_ROLLING_WINDOW: Final[str] = "rolling_window"


COMPACTION_TOOL_OUTPUT_CLEARED: Final[str] = "tool_output_cleared"


COMPACTION_REASON_WINDOW_EXCEEDED: Final[str] = "driver_window_exceeded"


LEGACY_PARK_REASONS: Final[dict[str, str]] = {"final_answer": "replied", "interrupt": "interrupted"}


LEGACY_SESSION_END_REASONS: Final[dict[str, str]] = {"timeout": "turn_cap"}


class StopReason(StrEnum):
    END_TURN = "end_turn"
    TOOL_USE = "tool_use"
    WRAP_UP = "wrap_up"


class LanguageStream(StrEnum):
    USER = "user"
    DELEGATE = "delegate"
    MODEL = "model"
    RELATION = "relation"
    COMPOSED = "composed"


class LanguagePairing(StrEnum):
    FINAL = "final"
    TURN = "turn"


class ToolMode(StrEnum):
    NONE = "none"
    NATIVE = "native"
    TEXT = "text"
    MCP = "mcp"


class RunOutcome(StrEnum):
    DONE = "done"
    FAILED = "failed"
    STOPPED = "stopped"


class RunRole(StrEnum):
    WORKER = "worker"
    REVIEWER = "reviewer"


class ReturnReason(StrEnum):
    REPLIED = "replied"
    MODEL_ERROR = "model_error"
    INTERRUPTED = "interrupted"


class SessionProducerKind(StrEnum):
    SESSION_STARTED = "session_started"
    MODEL = "model"
    TOOL = "tool"
    RETURN = "return"
    SESSION_END = "session_end"
    SESSION_PROMPT = "session_prompt"
    FIRST_MESSAGE = "first_message"
    INTERRUPT_FRAGMENT = "interrupt_fragment"
    SKILL_FRAGMENT = "skill_fragment"
    DRIVER_STEPPER = "driver_stepper"
    LANGUAGE = "language"
    SESSION_INPUT = "session_input"
    REPORT = "report"


SESSION_PRODUCER_KINDS: Final[frozenset[SessionProducerKind]] = frozenset(SessionProducerKind)


class SessionTriggerId(StrEnum):
    TOOL_ON_TOOL_CALL = "tool-on-tool-call"
    MODEL_ON_TOOL_RESULT = "model-on-tool-result"
    MODEL_WRAP_UP_ON_TOOL_RESULT = "model-wrap-up-on-tool-result"
    RETURN_ON_REPLY = "return-on-reply"
    RETURN_ON_MODEL_ERROR = "return-on-model-error"
    RETURN_ON_INTERRUPT = "return-on-interrupt"
    LANGUAGE_ON_REPLY = "language-on-reply"
    RETURN_ON_LANGUAGE = "return-on-language"
    REPORT_ON_RETURNED = "report-on-returned"
    END_ON_EXIT = "end-on-exit"
    END_ON_TURN_CAP = "end-on-turn-cap"
    END_ON_END_REQUEST = "end-on-end-request"
    INTERRUPT_FRAGMENT_ON_INTERRUPT_REQUEST = "interrupt-fragment-on-interrupt-request"
    DRIVER_STEPPER_ON_RETURNED = "driver-stepper-on-returned"
    MODEL_ON_USER_MESSAGE = "model-on-user-message"
    FIRST_MESSAGE_ON_SESSION_PROMPT = "first-message-on-session-prompt"
    SESSION_PROMPT_ON_USER_MESSAGE_CHANGE = "session-prompt-on-user-message-change"
    MODEL_ON_SESSION_PROMPT_CHANGE = "model-on-session-prompt-change"
    SKILL_FRAGMENT_ON_SESSION_PROMPT_CHANGE = "skill-fragment-on-session-prompt-change"
    SKILL_FRAGMENT_ON_USER_MESSAGE = "skill-fragment-on-user-message"
    MODEL_ON_SKILL_FRAGMENT = "model-on-skill-fragment"


RUN_SESSION_TRIGGER_IDS: Final[frozenset[SessionTriggerId]] = frozenset(
    {SessionTriggerId.REPORT_ON_RETURNED}
)


SESSION_TRIGGER_IDS: Final[frozenset[SessionTriggerId]] = frozenset(SessionTriggerId)


TOOL_NAME_DELEGATE: Final[str] = "delegate"


TOOL_NAME_RUN: Final[str] = "run"


TOOL_NAME_REVIEW: Final[str] = "review"


TOOL_NAME_BUILD: Final[str] = "build"


SUBSTRATE_MCP_SERVER: Final[str] = "substrate"


SUBSTRATE_LAUNCH_VARS: Final[frozenset[str]] = frozenset(
    {
        "SUBSTRATE_PYTHONHOME",
        "SUBSTRATE_HOME",
        "SUBSTRATE_TRACE_DIR",
        "SUBSTRATE_BOOT_ID",
        "SUBSTRATE_PARENT_PID",
    }
)


SKILL_SLASH_PREFIX: Final[str] = "skill:"


DRIVER_SLASH_SOURCE: Final[str] = "driver"


DELEGATE_SLASH_SOURCE: Final[str] = "delegate"


RUN_SLASH_SOURCE: Final[str] = "run"


CONTINUED_SLASH_SOURCE: Final[str] = "continued"


__all__ = [
    "RUN_SESSION_TRIGGER_IDS",
    "SESSION_PRODUCER_KINDS",
    "SESSION_TRIGGER_IDS",
    "SessionProducerKind",
    "SessionTriggerId",
    "RunRole",
    "RunOutcome",
    "RUN_SLASH_SOURCE",
    "SUBSTRATE_LAUNCH_VARS",
    "SUBSTRATE_MCP_SERVER",
    "TOOL_NAME_BUILD",
    "TOOL_NAME_DELEGATE",
    "TOOL_NAME_REVIEW",
    "TOOL_NAME_RUN",
    "END_ON_EXIT_SENTINEL",
    "LEGACY_PARK_REASONS",
    "LEGACY_SESSION_END_REASONS",
    "ParkReason",
    "SessionEndReason",
    "SessionWarningKind",
    "SKILL_SLASH_PREFIX",
    "DRIVER_SLASH_SOURCE",
    "DELEGATE_SLASH_SOURCE",
    "ToolMode",
    "LanguagePairing",
    "LanguageStream",
    "ReturnReason",
    "StopReason",
]
