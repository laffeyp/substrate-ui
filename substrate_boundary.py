"""substrate_boundary.py — the one import home for substrate in substrate-ui.

Every substrate name substrate-ui uses is re-exported here under today's
spelling, so a later substrate rename changes this file and no other. Built
for sprint 540 (stage 0 of the import-boundary refactor); the names are
enumerated from the 62 in-scope substrate-ui .py files, not from memory.
"""

from typing import Final

from substrate.models import (
    CliResponder,
    DeterministicResponder,
    DriverParamKey,
)
from substrate.agents.model_call import ModelRequest, ModelResponse, ModelUsage
from substrate.models.harness_streams import SUBSTRATE_MCP_SERVER
from substrate.models.models import OllamaResponder, ollama_base_url
from substrate.kernel.envelope import Subscription
from substrate.kernel.log.record_reader import read_record
from substrate.kernel.runtime import Runtime
from substrate.kernel.trigger import PerEvent
from substrate.kernel.termination import quiescence
from substrate.termination import (
    all_completed,
    any_of,
    pause_await_input,
    threshold_count,
)
from substrate.session.registry import (
    FreshSessionRequiresUserMessage,
    NameCollision,
    SessionEndedMidTurn,
    SessionManifest,
    SessionRegistry,
    SessionStatus,
    TornRecordOnResume,
)
from substrate.session.runs import build, hold as run_hold, review
from substrate.cli import _daemon as daemon_client
from substrate.language import catalog as language_catalog, drift as language_drift
from substrate.session import workspace
from substrate.session.language_view import language_view
from substrate.cli.interpreter import own_interpreter_env, release_python_home
from substrate.assay.cells import read_meta, read_rows, report_from_cells
from substrate.kernel.kinds import PRODUCER_CANCELLED, PRODUCER_STARTED
from substrate.kernel.names import ViewName
from substrate.kernel.producer import Producer
from substrate.kernel.topology import Initial, Topology
from substrate.kernel.trigger import Ctx, Trigger
from substrate.kernel.view import View
from substrate.kernel.errors import RecordGapError
from substrate.kernel.lifecycle import ProducerCancelled
from substrate.testing import assert_event, assert_no_event
from substrate import topologies as bundled
from substrate import session as session_pkg

from substrate.topologies.applications.best_of_n_verified import best_of_n_verified_topology
from substrate.topologies.applications.fanout_review import fanout_review_topology
from substrate.session.pair_coding_composite import pair_coding_application
from substrate.session.application_registry import load_manifests, spec_to_wire
from substrate.topologies.applications.research_sweep import research_sweep_topology
from substrate.topologies.code_review import DEFAULT_ROLES
from substrate.session.run import RunSpec
from substrate.session import registry as session_registry
from substrate.session import (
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
from substrate.session.config import SessionConfig
from substrate.session.environment import session_baseline
from substrate.session.model_class import (
    GuidanceLevel,
    LEVEL_BUNDLES,
    class_variant,
    classify,
    guidance_bundle,
    guidance_level,
)
from substrate.session.roles import resolve_role_prompt
from substrate.session.skills import make_skill_tool
from substrate.session.transcript import DriverContextCache, resolve_driver_context
from substrate.session.vocabulary import (
    Attachment,
    Control,
    HANDOFF_DEFAULT,
    HANDOFF_TEXTS,
    HandoffPosition,
    LANGUAGE_INTENTS,
    LEGACY_SESSION_KINDS,
    LENGTH_DEFAULT,
    LengthPosition,
    TONE_DEFAULT,
    TURN_END_KINDS,
    TonePosition,
)
from substrate.session.registry import (
    PENDING_INTERRUPT,
    SessionBusy,
    _record_state,
    _scan_record_status,
)
from substrate.topologies.tool_loop import INJECTED_EVENT_KINDS, tool_loop_topology
from substrate.tools.background import TaskStatus, TaskTable
from substrate.session.delegate import (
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
from substrate.tools import Tool, full_suite

FILE_WRITTEN: Final[str] = FileWritten.__name__
TOPOLOGY_RUN_STARTED: Final[str] = TopologyRunStarted.__name__


def session_topology(**settings):
    """Build a session topology from today's keyword arguments.

    substrate's `session_topology` takes one `SessionConfig`; this wrapper builds it from the
    keyword arguments `server.py`, `scripts/gen_kinds.py` and the tests pass, so those callers
    stay unchanged.
    """
    return _session_topology(config=SessionConfig(**settings))


# `api` — a namespace that stands in for the retired `substrate.api` facade. Substrate's
# public types now live in their owning modules (kernel/, record_views, replay, termination,
# etc.); substrate-ui's server.py reads them through this one handle so the rename stays
# local to this file.
import types as _types  # noqa: E402

from substrate.home import substrate_home as _substrate_home  # noqa: E402
from substrate.kernel.kinds import (  # noqa: E402
    LIFECYCLE_KINDS as _LIFECYCLE_KINDS,
    PRODUCER_CANCELLED as _PRODUCER_CANCELLED,
    RUN_FINALISED as _RUN_FINALISED,
    RUN_STARTED as _RUN_STARTED,
    TRIGGER_FIRED as _TRIGGER_FIRED,
    RunStatus as _RunStatus,
)
from substrate.kernel.errors import (  # noqa: E402
    FsyncError as _FsyncError,
    ProducerNotFound as _ProducerNotFound,
    RecordGapError as _RecordGapError,
    SequenceOutOfRange as _SequenceOutOfRange,
    describe_error as _describe_error,
)
from substrate.kernel.log.live import attach as _attach  # noqa: E402
from substrate.kernel.log.record_reader import (  # noqa: E402
    read_last_envelope as _read_last_envelope,
    read_record as _read_record,
)
from substrate.kernel.external_event import (  # noqa: E402
    RecordNotAtRestError as _RecordNotAtRestError,
)
from substrate.kernel.runtime import Runtime as _Runtime  # noqa: E402
from substrate.record_views.divergence import (  # noqa: E402
    first_divergence as _first_divergence,
)
from substrate.record_views.graph import (  # noqa: E402
    run_graph as _run_graph,
    topology_graph as _topology_graph,
)
from substrate.record_views.narration import (  # noqa: E402
    narrate as _narrate,
    narration_summary as _narration_summary,
)
from substrate.record_views.provenance import (  # noqa: E402
    explain_producer as _explain_producer,
    trace_ancestry as _trace_ancestry,
)
from substrate.session.bundles import (  # noqa: E402
    BundleNotFoundError as _BundleNotFoundError,
    list_bundles as _list_bundles,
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
    RecordGapError=_RecordGapError,
    SequenceOutOfRange=_SequenceOutOfRange,
    describe_error=_describe_error,
    attach=_attach,
    read_last_envelope=_read_last_envelope,
    read_record=_read_record,
    RecordNotAtRestError=_RecordNotAtRestError,
    Runtime=_Runtime,
    explain_producer=_explain_producer,
    first_divergence=_first_divergence,
    narrate=_narrate,
    narration_summary=_narration_summary,
    run_graph=_run_graph,
    topology_graph=_topology_graph,
    trace_ancestry=_trace_ancestry,
    BundleNotFoundError=_BundleNotFoundError,
    list_bundles=_list_bundles,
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
    "HANDOFF_TEXTS",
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
    "all_completed",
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
    "own_interpreter_env",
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
