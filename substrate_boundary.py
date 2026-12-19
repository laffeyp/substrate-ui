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
from topologies.session.session_management.session_catalog.manifest import SessionStatus
from command_line import daemon_client
from topologies.session.language_analysis.text_measurement import catalog as language_catalog
from topologies.session.language_analysis.text_measurement import drift as language_drift
from topologies.session.workspace_access import git_rules as workspace
from topologies.session.language_analysis import settings as language_settings
from topologies.session.language_analysis.view import language_view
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
from topologies.session.build_and_review_runs.run_specification import RunSpec
from topologies.session.events import FileWritten
from topologies.session.events import ModelReply
from topologies.session.events import Park
from topologies.session.events import Returned
from topologies.session.events import SessionEndRequested
from topologies.session.events import SessionWarning
from topologies.session.events import TopologyRunStarted
from topologies.session.events import UserMessage
from topologies.session.events import Attachment
from topologies.session.events import LEGACY_SESSION_KINDS
from topologies.session.events import TURN_END_KINDS
from substrate.topologies.tool_loop.events import (
    FinalAnswer,
    ToolCall,
    ToolResult,
    INJECTED_EVENT_KINDS,
)
from topologies.session.topology_definition import session_topology as _session_topology
from topologies.session.topology_configuration import SessionConfig
from topologies.session.prompt_assembly.guidance_bundles.guidance_level import GuidanceLevel
from topologies.session.prompt_assembly.guidance_bundles.guidance_level import LEVEL_BUNDLES
from topologies.session.prompt_assembly.guidance_bundles.guidance_level import guidance_bundle
from topologies.session.prompt_assembly.guidance_bundles.guidance_level import guidance_level
from topologies.session.model_drivers.model_class import classify
from topologies.session.prompt_assembly.roles import resolve_role_prompt
from topologies.session.session_vocabulary.controls import Control
from topologies.session.session_vocabulary.controls import HANDOFF_DEFAULT
from topologies.session.session_vocabulary.controls import HANDOFF_TEXTS
from topologies.session.session_vocabulary.controls import HandoffPosition
from topologies.session.session_vocabulary.controls import LANGUAGE_INTENTS
from topologies.session.session_vocabulary.controls import LENGTH_DEFAULT
from topologies.session.session_vocabulary.controls import LengthPosition
from topologies.session.session_vocabulary.controls import TONE_DEFAULT
from topologies.session.session_vocabulary.controls import TonePosition
from substrate.topologies.tool_loop.model_step import model_step
from substrate.topologies.tool_loop.topology import tool_loop_topology
from substrate.tools.background_tasks import TaskStatus, TaskTable
from topologies.session.child_session_delegation.delegate_tool import SESSION_ENDED_MID_DELEGATE
from topologies.session.child_session_delegation.delegate_tool import prefix_context_slice
from substrate.tools.suite import file_and_shell_suite
from substrate.tools.tool import Tool

FILE_WRITTEN: Final[str] = FileWritten.__name__
TOPOLOGY_RUN_STARTED: Final[str] = TopologyRunStarted.__name__


def session_topology(**settings):
    return _session_topology(config=SessionConfig(**settings))


import types as _types  # noqa: E402

from substrate import (  # noqa: E402
    FsyncError as _FsyncError,
    ProducerNotFoundError as _ProducerNotFoundError,
    RecordNotAtRestError as _RecordNotAtRestError,
    SequenceOutOfRangeError as _SequenceOutOfRangeError,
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
from topologies.session.prompt_assembly.guidance_bundles.bundles import (  # noqa: E402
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
    ProducerNotFoundError=_ProducerNotFoundError,
    RecordGapError=RecordGapError,
    SequenceOutOfRangeError=_SequenceOutOfRangeError,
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
