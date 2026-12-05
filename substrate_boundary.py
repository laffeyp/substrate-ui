"""substrate_boundary.py — the one import home for substrate in substrate-ui.

Every substrate name substrate-ui uses is re-exported here under today's
spelling, so a later substrate rename changes this file and no other. Built
for sprint 540 (stage 0 of the import-boundary refactor); the names are
enumerated from the 62 in-scope substrate-ui .py files, not from memory.
"""

from typing import Final

from substrate import api
from substrate.adapters import (
    CliResponder,
    DeterministicResponder,
    DriverParamKey,
    ModelRequest,
    ModelResponse,
    ModelUsage,
)
from substrate.adapters.harness_streams import SUBSTRATE_MCP_SERVER
from substrate.adapters.models import OllamaResponder, ollama_base_url
from substrate.api import (
    PerEvent,
    Runtime,
    Subscription,
    any_of,
    pause_await_input,
    quiescence,
    read_record,
    threshold_count,
)
from substrate.app import (
    FreshSessionRequiresUserMessage,
    NameCollision,
    SessionEndedMidTurn,
    SessionManifest,
    SessionRegistry,
    SessionStatus,
    TornRecordOnResume,
    build,
    daemon_client,
    language_catalog,
    language_drift,
    language_view,
    release_python_home,
    review,
    run_hold,
    workspace,
)
from substrate.assay.cells import read_meta, read_rows, report_from_cells
from substrate.kernel.constants import PRODUCER_CANCELLED, PRODUCER_STARTED
from substrate.declaration import Ctx, Initial, Producer, Topology, Trigger, View, ViewName
from substrate.kernel.errors import RecordGapError
from substrate.lifecycle import ProducerCancelled
from substrate.testing import assert_event, assert_no_event
from substrate.topologies import bundled, session as session_pkg
from substrate.topologies.applications.best_of_n_verified import best_of_n_verified_topology
from substrate.topologies.applications.fanout_review import fanout_review_topology
from substrate.topologies.session.pair_coding_composite import pair_coding_application
from substrate.topologies.session.application_registry import load_manifests, spec_to_wire
from substrate.topologies.applications.research_sweep import research_sweep_topology
from substrate.topologies.code_review import DEFAULT_ROLES
from substrate.topologies.session.run import RunSpec
from substrate.topologies.session import registry as session_registry
from substrate.topologies.session import (
    FileWritten,
    FinalAnswer,
    ModelReply,
    Park,
    Returned,
    SessionEndRequested,
    SessionWarning,
    ToolCall,
    ToolResult,
    TopologyRunStarted,
    UserMessage,
    session_topology as _session_topology,
)
from substrate.topologies.session.config import SessionConfig
from substrate.topologies.session.environment import session_baseline
from substrate.topologies.session.model_class import (
    GuidanceLevel,
    LEVEL_BUNDLES,
    class_variant,
    classify,
    guidance_bundle,
    guidance_level,
)
from substrate.topologies.session.roles import resolve_role_prompt
from substrate.topologies.session.skills import make_skill_tool
from substrate.topologies.session.transcript import DriverContextCache, resolve_driver_context
from substrate.topologies.session.vocabulary import (
    Attachment,
    Control,
    HANDOFF_DEFAULT,
    HandoffPosition,
    LANGUAGE_INTENTS,
    LEGACY_SESSION_KINDS,
    LENGTH_DEFAULT,
    LengthPosition,
    TONE_DEFAULT,
    TURN_END_KINDS,
    TonePosition,
)
from substrate.topologies.session.registry import (
    PENDING_INTERRUPT,
    SessionBusy,
    _record_state,
    _scan_record_status,
)
from substrate.topologies.tool_loop import INJECTED_EVENT_KINDS, tool_loop_topology
from substrate.topologies.tool_loop.background import TaskStatus, TaskTable
from substrate.topologies.session.delegate import (
    SESSION_ENDED_MID_DELEGATE,
    make_delegate,
    prefix_context_slice,
)
from substrate.topologies.tool_loop.substrate_tools import (
    make_inspect_record,
    make_list_applications,
    make_list_records,
    make_list_sessions,
    make_list_topologies,
    make_run_topology,
    make_run_topology_poll,
)
from substrate.topologies.tool_loop.tools import Tool, full_suite

FILE_WRITTEN: Final[str] = FileWritten.__name__
TOPOLOGY_RUN_STARTED: Final[str] = TopologyRunStarted.__name__


def session_topology(**settings):
    """Build a session topology from today's keyword arguments.

    substrate's `session_topology` takes one `SessionConfig`; this wrapper builds it from the
    keyword arguments `server.py`, `scripts/gen_kinds.py` and the tests pass, so those callers
    stay unchanged.
    """
    return _session_topology(config=SessionConfig(**settings))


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
    "CliResponder",
    "ModelRequest",
    "ModelResponse",
    "ModelUsage",
    "Control",
    "DEFAULT_ROLES",
    "DeterministicResponder",
    "DriverContextCache",
    "DriverParamKey",
    "FILE_WRITTEN",
    "FileWritten",
    "FinalAnswer",
    "FreshSessionRequiresUserMessage",
    "GuidanceLevel",
    "HANDOFF_DEFAULT",
    "HandoffPosition",
    "INJECTED_EVENT_KINDS",
    "LANGUAGE_INTENTS",
    "LEGACY_SESSION_KINDS",
    "LENGTH_DEFAULT",
    "LEVEL_BUNDLES",
    "LengthPosition",
    "ModelReply",
    "NameCollision",
    "OllamaResponder",
    "PENDING_INTERRUPT",
    "PRODUCER_CANCELLED",
    "PRODUCER_STARTED",
    "Park",
    "PerEvent",
    "RecordGapError",
    "Returned",
    "RunSpec",
    "Runtime",
    "SESSION_ENDED_MID_DELEGATE",
    "SUBSTRATE_MCP_SERVER",
    "SessionBusy",
    "SessionEndRequested",
    "SessionEndedMidTurn",
    "SessionManifest",
    "SessionRegistry",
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
    "TornRecordOnResume",
    "UserMessage",
    "_record_state",
    "_scan_record_status",
    "any_of",
    "api",
    "assert_event",
    "assert_no_event",
    "best_of_n_verified_topology",
    "build",
    "bundled",
    "class_variant",
    "classify",
    "daemon_client",
    "fanout_review_topology",
    "full_suite",
    "guidance_bundle",
    "guidance_level",
    "language_catalog",
    "language_drift",
    "language_view",
    "load_manifests",
    "make_delegate",
    "make_inspect_record",
    "make_list_applications",
    "make_list_records",
    "make_list_sessions",
    "make_list_topologies",
    "make_run_topology",
    "make_run_topology_poll",
    "make_skill_tool",
    "ollama_base_url",
    "pair_coding_application",
    "pause_await_input",
    "prefix_context_slice",
    "quiescence",
    "read_meta",
    "read_record",
    "read_rows",
    "release_python_home",
    "report_from_cells",
    "research_sweep_topology",
    "resolve_driver_context",
    "resolve_role_prompt",
    "review",
    "run_hold",
    "session_baseline",
    "session_pkg",
    "session_registry",
    "session_topology",
    "spec_to_wire",
    "threshold_count",
    "tool_loop_topology",
    "workspace",
]
