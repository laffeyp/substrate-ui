"""substrate_boundary.py — the one import home for substrate in substrate-ui.

Every substrate name substrate-ui uses is re-exported here under today's
spelling, so a later substrate rename changes this file and no other. Built
for sprint 540 (stage 0 of the import-boundary refactor); the names are
enumerated from the 62 in-scope substrate-ui .py files, not from memory.
"""

from typing import Final

from substrate.models.command_line.responder import CommandLineResponder
from substrate.models.deterministic_responder import DeterministicResponder
from substrate.models.model_call import ModelRequest, ModelResponse, ModelUsage
from substrate.models.ollama.connection import ollama_base_url
from substrate.models.ollama.responder import OllamaResponder
from substrate.event import Subscription
from substrate.trigger import PerEvent, Ctx
from substrate import (
    RecordGapError,
    Runtime,
    all_completed,
    any_of,
    pause_await_input,
    quiescence,
    read_record,
    threshold_count,
    Producer,
    Topology,
    Trigger,
    View,
)
from topologies.session.registry.manifest import SessionStatus
from command_line import daemon_client
from topologies.session.language.analysis import (
    catalog as language_catalog,
    drift as language_drift,
)
from topologies.session.workspace import git_rules as workspace
from topologies.session.language import settings as language_settings
from topologies.session.language.view import language_view
from substrate.cli.interpreter import release_python_home
from substrate.evaluation.assay_format import (
    ReportFile,
    read_meta,
    read_report,
    read_rows,
    report_path,
    write_report,
)
from substrate import PRODUCER_CANCELLED, PRODUCER_STARTED
from substrate import ViewName
from substrate.topology.definition import Initial
from substrate.runtime.lifecycle_events import ProducerCancelled
from substrate.testing_support.assertions import assert_event, assert_no_event

from substrate.topologies.code_review import DEFAULT_ROLES
from topologies.session.run_report import RunSpec
from topologies.session.events import (
    FileWritten,
    ModelReply,
    Park,
    Returned,
    SessionEndRequested,
    SessionWarning,
    TopologyRunStarted,
    UserMessage,
    Attachment,
    LEGACY_SESSION_KINDS,
    TURN_END_KINDS,
)
from substrate.topologies.tool_loop.events import (
    FinalAnswer,
    ToolCall,
    ToolResult,
    INJECTED_EVENT_KINDS,
)
from topologies.session.definition import session_topology as _session_topology
from topologies.session.config import SessionConfig
from topologies.session.bundles.guidance_level import (
    GuidanceLevel,
    LEVEL_BUNDLES,
    guidance_bundle,
    guidance_level,
)
from topologies.session.drivers.model_class import classify
from topologies.session.prompts.roles import resolve_role_prompt
from topologies.session.vocabulary.controls import (
    Control,
    HANDOFF_DEFAULT,
    HANDOFF_TEXTS,
    HandoffPosition,
    LANGUAGE_INTENTS,
    LENGTH_DEFAULT,
    LengthPosition,
    TONE_DEFAULT,
    TonePosition,
)
from substrate.topologies.tool_loop.model_step import model_step
from substrate.topologies.tool_loop.topology import tool_loop_topology
from substrate.tools.background_tasks import TaskStatus, TaskTable
from topologies.session.delegation.delegate_tool import (
    SESSION_ENDED_MID_DELEGATE,
    prefix_context_slice,
)
from substrate.tools.suite import file_and_shell_suite
from substrate.tools.tool import Tool

FILE_WRITTEN: Final[str] = FileWritten.__name__
TOPOLOGY_RUN_STARTED: Final[str] = TopologyRunStarted.__name__


def session_topology(**settings):
    return _session_topology(config=SessionConfig(**settings))


import types as _types  # noqa: E402

from substrate import (  # noqa: E402
    FsyncError as _FsyncError,
    ProducerNotFound as _ProducerNotFound,
    RecordNotAtRestError as _RecordNotAtRestError,
    SequenceOutOfRange as _SequenceOutOfRange,
    attach as _attach,
    explain_producer as _explain_producer,
    first_divergence as _first_divergence,
    narrate as _narrate,
    narration_summary as _narration_summary,
    run_graph as _run_graph,
    substrate_home as _substrate_home,
    topology_graph as _topology_graph,
    trace_ancestry as _trace_ancestry,
)
from substrate import (  # noqa: E402
    LIFECYCLE_KINDS as _LIFECYCLE_KINDS,
    PRODUCER_CANCELLED as _PRODUCER_CANCELLED,
    RUN_FINALISED as _RUN_FINALISED,
    RUN_STARTED as _RUN_STARTED,
    TRIGGER_FIRED as _TRIGGER_FIRED,
    RunStatus as _RunStatus,
)
from substrate import describe_error as _describe_error  # noqa: E402
from substrate.record.record_reader import (  # noqa: E402
    read_last_envelope as _read_last_envelope,
)
from topologies.session.bundles.bundles import (  # noqa: E402
    BundleNotFoundError as _BundleNotFoundError,
)

api = _types.SimpleNamespace(
    LIFECYCLE_KINDS=_LIFECYCLE_KINDS,
    PRODUCER_CANCELLED=_PRODUCER_CANCELLED,
    RUN_FINALISED=_RUN_FINALISED,
    RUN_STARTED=_RUN_STARTED,
    TRIGGER_FIRED=_TRIGGER_FIRED,
    RunStatus=_RunStatus,
    substrate_home=_substrate_home,
    FsyncError=_FsyncError,
    ProducerNotFound=_ProducerNotFound,
    RecordGapError=RecordGapError,
    SequenceOutOfRange=_SequenceOutOfRange,
    describe_error=_describe_error,
    attach=_attach,
    read_last_envelope=_read_last_envelope,
    read_record=read_record,
    RecordNotAtRestError=_RecordNotAtRestError,
    Runtime=Runtime,
    explain_producer=_explain_producer,
    first_divergence=_first_divergence,
    narrate=_narrate,
    narration_summary=_narration_summary,
    run_graph=_run_graph,
    topology_graph=_topology_graph,
    trace_ancestry=_trace_ancestry,
    BundleNotFoundError=_BundleNotFoundError,
)

__all__ = [
    "Ctx",
    "Initial",
    "Producer",
    "ProducerCancelled",
    "Topology",
    "Trigger",
    "View",
    "ViewName",
    "Attachment",
    "CommandLineResponder",
    "ModelRequest",
    "ModelResponse",
    "ModelUsage",
    "Control",
    "DEFAULT_ROLES",
    "DeterministicResponder",
    "FILE_WRITTEN",
    "FileWritten",
    "FinalAnswer",
    "GuidanceLevel",
    "HANDOFF_DEFAULT",
    "HANDOFF_TEXTS",
    "HandoffPosition",
    "INJECTED_EVENT_KINDS",
    "LANGUAGE_INTENTS",
    "LEGACY_SESSION_KINDS",
    "LENGTH_DEFAULT",
    "LEVEL_BUNDLES",
    "LengthPosition",
    "ModelReply",
    "OllamaResponder",
    "PRODUCER_CANCELLED",
    "PRODUCER_STARTED",
    "Park",
    "PerEvent",
    "RecordGapError",
    "Returned",
    "RunSpec",
    "Runtime",
    "SESSION_ENDED_MID_DELEGATE",
    "SessionEndRequested",
    "SessionStatus",
    "SessionWarning",
    "Subscription",
    "TONE_DEFAULT",
    "TOPOLOGY_RUN_STARTED",
    "TURN_END_KINDS",
    "TaskStatus",
    "TaskTable",
    "TonePosition",
    "Tool",
    "ToolCall",
    "ToolResult",
    "TopologyRunStarted",
    "UserMessage",
    "all_completed",
    "any_of",
    "api",
    "assert_event",
    "assert_no_event",
    "classify",
    "daemon_client",
    "file_and_shell_suite",
    "guidance_bundle",
    "guidance_level",
    "language_catalog",
    "language_drift",
    "language_settings",
    "language_view",
    "model_step",
    "ollama_base_url",
    "pause_await_input",
    "prefix_context_slice",
    "quiescence",
    "read_meta",
    "read_record",
    "read_report",
    "ReportFile",
    "write_report",
    "read_rows",
    "release_python_home",
    "report_path",
    "resolve_role_prompt",
    "session_topology",
    "threshold_count",
    "tool_loop_topology",
    "workspace",
]
