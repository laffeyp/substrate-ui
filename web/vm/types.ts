// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// web/vm/types.ts — the Presentation Model's public shape.
//
// The window (web/app/App.tsx and its areas) reads its render input from `Snapshot` and calls the
// SessionController's actions. No DOM, no framework. (Sprint 341, plan row F6, F348: this comment named
// the classic shell, now in _deprecated/classic-tree/, and dc-runtime, now in _deprecated/dc-runtime/.)
import type { TaskStatusValue } from "../vocabulary/statuses.gen";
import { EnvelopeKind } from "../vocabulary/envelope_kinds.gen";
import { PaneDrawnConnection } from "../vocabulary/signals.gen";

export const TranscriptRole = {
  User: "user",
  Model: "model",
  Tool: "tool",
  Park: "park",
  Ended: "ended",
  Warning: "warning",
} as const;

export type TranscriptRoleValue = typeof TranscriptRole[keyof typeof TranscriptRole];

/** One envelope on the SSE record stream, mirrored from substrate-side. */
export interface RecordEnvelope {
  seq: number;
  kind: string;
  payload: Record<string, unknown>;
  t?: number;
  schema?: string;
  producer?: { kind?: string; instance?: string } | null;
}

/** One row a View renders for the transcript. Derived from an envelope. */
export interface TranscriptRow {
  seq: number;
  kind: string;
  role: "user" | "model" | "system" | "tool" | "park" | "ended" | "warning" | "compacted" | "thinking";
  text: string;
  toolName?: string;
  toolOk?: boolean;
  // Phase 8 · 21a/21b: expandable tool card. A `ToolCall` row carries
  // its `call_id`, the full `args`, and the `step` from the envelope
  // payload. The matching `ToolResult` row carries the same call_id
  // plus the `output` (or `error`), so the client can pair them and
  // render one card. The row builder in `session_controller.ts`
  // populates these off `payload.args` / `payload.output`.
  callId?: string;
  /** UI sprint 101 — one tool call's identity within the session: `${callId}@${seq of its
   *  ToolCall}`. The kernel numbers call ids per turn (c0, c1, …), so a bare callId recurs
   *  across turns; pairing results, progress and open state by it mixed up calls. */
  callKey?: string;
  args?: string[];
  output?: string;
  error?: string;
  toolStep?: number;
  /** UI sprints 129, 131: `harness` on a harness driver's call to its own tool
   *  (HarnessToolCall); `mcp` on Substrate's ToolCall a harness made over MCP; absent otherwise. */
  toolRoute?: string;
  /** UI sprint 162: `/help`'s list, one entry per command, drawn as rows. */
  helpRows?: { usage: string; about: string }[];
  /** Sprint 452: a user message's chips: the echo's from the bar, then the record's attachments (with `text`, what the
   *  model read: content or the reference line). */
  attachments?: { kind: string; label: string; ref: string; text?: string }[];
}

/** A tool card's call row: Substrate's `ToolCall` or a harness driver's `HarnessToolCall`. */
export function isToolCallRow(row: { kind: string }): boolean {
  return row.kind === EnvelopeKind.ToolCall || row.kind === EnvelopeKind.HarnessToolCall;
}

/** A tool card's result row, folded into its call's card. */
export function isToolResultRow(row: { kind: string }): boolean {
  return row.kind === EnvelopeKind.ToolResult || row.kind === EnvelopeKind.HarnessToolResult;
}

/** One bash background task, as the daemon describes it (UI sprint 105). */
export interface BackgroundTaskRow {
  task_id: string;
  command: string;
  status: TaskStatusValue;  // generated from the kernel (UI sprint 107)
  exit: number | null;
  runtime_s: number;
  stopped_because: string | null;
}

/** UI sprint 182 — one run a session started (kernel K330, GET /api/session/<id>/runs). */
export interface RunSessionRow {
  session_id: string;
  role: string;
  record_root: string;
  driven: boolean;  // the topology, not a person, writes the session's next message
}

export interface RunRow {
  run_id: string;
  topology: string;
  sessions: RunSessionRow[];
  running: boolean;
  outcome: string | null;  // set once the run ended
}

export interface SessionRow {
  sessionId: string;
  name: string;
  driver: string;
  status: "live" | "parked" | "interrupted" | "ended";
  workspacePath: string | null;
  workspaceShape: string | null;
  createdAt: number;
}

/** One row a View renders in the workspace-picker list. */
export interface WorkspaceRow {
  path: string;
  shape: string;
}

/** One assay on the machine: a cells file in the bench results folder and its provenance
 *  (`/api/assays`, daemon/runs/routes_records.py `_assays_index`). Null fields were absent from the file's meta. */
export interface AssayRow {
  name: string;
  fingerprint: string | null;
  strongModel: string | null;
  weakModels: string[];
  margin: number | null;
  trials: number | null;
  nCells: number;
  arms: string[];
}

/** One arm's line in an assay's report (substrate `assay/report.py` `ArmReport`). The delta, its
 *  interval and the verdict are null for the control arm and whenever the control did not run. */
export interface AssayArm {
  arm: string;
  role: string;
  nCases: number;
  passes: number;
  /** pass^k: a case counts only if every trial passed. */
  passRate: number;
  passAt1: number;
  complete: boolean;
  deltaPassK: number | null;
  ciLow: number | null;
  ciHigh: number | null;
  /** superior | equivalent | inferior | inconclusive, against the margin. */
  equivalence: string | null;
  fdrSignificant: boolean | null;
  completionTokens: number;
  elapsedMs: number;
  modelCalls: number;
  verdictCounts: Record<string, number>;
}

/** One assay's report (`/api/assay/<name>`, substrate `report_from_cells`). */
export interface AssayReport {
  name: string;
  suite: string;
  primaryMetric: string;
  nullRule: string;
  /** pass, fail or no-control-ran; with any but pass, no arm has a delta. */
  controlCheck: { state: string; detail: string };
  controlArm: string | null;
  /** Arms whose graded rate fell below the pre-registered floor. */
  unpublishable: { arm: string; gradedRate: number; threshold: number; reason: string }[];
  /** verified, tampered or unverified: whether the recorded config matches the cells. */
  provenance: string | null;
  margin: number | null;
  arms: AssayArm[];
}

/** One row a View renders in the bundle-picker list. `/api/bundles`
 * returns these; the reveal shell's bundle picker binds to them. */
export interface BundleRow {
  name: string;
  description: string;
  slotCount: number;
}

/** One producer node inside the topology graph. */
export interface ProducerNode {
  kind: string;
  emits: string[];
  initial: boolean;
  deterministic: boolean;
}

/** One trigger edge inside the topology graph. */
export interface TriggerEdge {
  id: string;
  onKind: string;
  /** The subscribed event kinds, one per entry (`onKind` joins them). */
  on: string[];
  starts: string;
  /** PerEvent or Once. */
  policy: string;
}

/** One route: it stages an event's data into a named slot. */
export interface RouteEdge {
  id: string;
  slot: string;
}

/** The topology graph the reveal-view structure lens renders. */
export interface TopologyGraph {
  producers: ProducerNode[];
  triggers: TriggerEdge[];
  /** The record's View names, and its termination policy, as the RunStarted manifest gives them. */
  views: string[];
  termination: string[];
  routes: RouteEdge[];
  /** Kinds written into the record from outside the topology (UI sprint 138, server `_topology_graph`). */
  outside: string[];
  exports: string[];
  baseline: Record<string, unknown>;
  config: Record<string, unknown>;
}

/** The connection lifecycle the transcript reflects. */
export type ConnectionState = PaneDrawnConnection;

/** The full read-model. Every View pulls its fields from here. */
export interface Snapshot {
  sessionId: string | null;
  sessionName: string | null;
  driver: string | null;
  bundleSlug: string | null;
  /** UI sprint 143 (kernel K296): the Length and Tone positions; null is the default. */
  length: string | null;
  tone: string | null;
  /** Kernel K334 (vocabulary § Y): how readily the model hands work to a topology; null is the default. */
  handoff: string | null;
  /** Sprint 553 — the model's thinking switch: `driver_params.think`. null is unset, so the
   *  per-model probe decides (on for every daily driver today). */
  think: boolean | null;
  reasoningEffort: string | null;
  workspacePath: string | null;
  workspaceShape: string | null;
  turnIndex: number;
  transcript: TranscriptRow[];
  parkReason: string | null;
  /** UI sprint 101 — a turn known to be over without a Park: the last turn request came back
   *  with an error (timeout, 500, refusal), or at attach the server said the session was not
   *  running while the record's last turn never parked. Any turn whose UserMessage was written
   *  before `atT` (epoch seconds) is over, not live. Cleared by the next turn. */
  turnFailure: { detail: string; atT: number } | null;
  /** UI sprint 105 — the session's bash background tasks (GET /api/session/<id>/tasks). */
  backgroundTasks: BackgroundTaskRow[];
  /** UI sprint 182 — the runs this session started (kernel K330). */
  runs: RunRow[];
  /** UI sprint 182 — set when the pane shows a run's session, whose messages its topology writes:
   *  the line that says so. Typing is refused while it is set. */
  viewOnly: string | null;
  /** UI sprint 169 — the kernel's language view of the record (GET /api/session/<id>/language);
   *  null until fetched. Refreshed after each turn returns. */
  language: LanguageView | null;
  /** UI sprint 172 — `/language off` hides the bar line's shifts; `/language clear` hides those
   *  recorded up to this seq; `/language` (or `open`) bumps the tick and the meta view opens the lens. */
  languageOff: boolean;
  /** Sprint 552 — the kill switch: the server's `language` flag. False means the language
   *  module is off (no per-turn LanguageProfile write, /language answers empty). */
  languageEnabled: boolean;
  languageClearedSeq: number;
  languageOpenTick: number;
  endedReason: string | null;
  driverRoster: string[];
  driverDefault: string | null;
  /** Sprint 084 — grouped roster for the sectioned picker. Populated by
   *  loadDriverRoster from the server's cli / ollama_cloud / ollama_local
   *  live probes. Empty groups drop out. `driverRoster` above remains the
   *  flat legacy list for pickDriver and other consumers. */
  driverGroups: { label: string; entries: string[] }[];
  /** Sprint 087b — two-level per-CLI model tree. Server sends
   *  `cli_versions: {claude: {families:[{id,label,default_pin,pins:[{id,label}]}], default_family}, ...}`.
   *  Family row expands into its pins. A CLI without families has no
   *  version picker. Null when loadDriverRoster has not run yet. */
  cliVersions: Record<string, {
    families: { id: string; label: string; default_pin: string | null; pins: { id: string; label: string }[] }[];
    default_family: string | null;
  }> | null;
  reasoningLevels: Record<string, { levels: string[]; default: string | null; can_disable: boolean }>;
  /** Sprint 087 — the current pick per CLI. The value is either a
   *  family id or a pin id; the server resolves either shape.
   *  Absent key = default (server substitutes default_family →
   *  default_pin). pickDriverVersion writes here; openSession folds
   *  this into driver_params.driver_version. */
  driverVersion: Record<string, string>;
  liveSessions: SessionRow[];
  recentWorkspaces: WorkspaceRow[];
  bundleRoster: BundleRow[];
  connection: ConnectionState;
  lastError: string | null;
  topologyGraph: TopologyGraph | null;
  /** The raw envelope stream for the currently bound session, in seq
   * order. The transcript is a compact projection of this; the stream
   * lens renders it directly. */
  rawEnvelopes: RecordEnvelope[];
  /** Phase 8 item 8: streaming tool output keyed by call_id. Each
   * ToolProgress envelope for a call appends its `chunk` (or on eof,
   * marks the entry closed). The tool card renders `progressByCallId[cid]`
   * beneath the running row and seals when the paired ToolResult lands.
   * Empty for calls that never streamed (calculator, read_file, etc.). */
  progressByCallId: Record<string, { text: string; eof: boolean; droppedLines: number }>;
  /** Sprint 530: the count of envelopes the session has received. */
  envelopeCount: number;
  /** Sprint 530: the count of ToolResult and FileWritten envelopes received. */
  writeCount: number;
  /** Sprint 530: each tool call's result row, keyed by callKey (or callId). */
  resultByCallId: Record<string, TranscriptRow>;
  /** Sprint 723: `rawEnvelopes`, `transcript`, `progressByCallId` and `resultByCallId` grow in place while the
   *  controller folds a batch: the same array or map for as long as the session is bound, never copied per
   *  frame. These four numbers change whenever the collection they name changes (an append, a replaced row, a
   *  new session), so a reader that memoizes on a collection compares its version, not its reference. */
  envelopesVersion: number;
  transcriptVersion: number;
  progressVersion: number;
  resultsVersion: number;
  /** Sprint 530: the last UserMessage envelope on the record, for the activity strip. */
  lastUserMessage: RecordEnvelope | null;
  /** Sprint 530: the last Returned / Park / SessionEnded envelope, for the activity strip. */
  lastTurnEnd: RecordEnvelope | null;
  /** Sprint 530: tool calls started since the last UserMessage. */
  turnToolCount: number;
  /** Sprint 530: the name of the most recently opened tool call in the current turn (empty when none is open). */
  turnLiveToolName: string;
}

/** UI sprint 169: one point of a watched measure's series (kernel `app.language_view`). */
export interface LanguagePoint {
  seq: number;
  turn: number;
  value: number;
  window: number | null;
  /** The value in standard deviations of the detector's warm-up; null before the warm-up ends. */
  deviation: number | null;
}

export interface LanguageLane {
  warmup_span: number | null;
  warmup_end_seq: number | null;
  mean: number | null;
  sd: number | null;
  points: LanguagePoint[];
}

/** A `substrate language` line (kernel `language_lines`); only the fields the lens reads. */
export interface LanguageLine {
  seq: number;
  stream: string;
  turn?: number;
  pairing?: string;
  values: Record<string, unknown>;
}

export interface LanguageView {
  lines: LanguageLine[];
  lanes: Record<string, Record<string, LanguageLane>>;
  shifts: { seq: number; turn: number; stream: string; measure: string; direction: string; source_seq: number }[];
  changes: { seq: number; turn: number; field: string; old: string; new: string }[];
  warmup?: number;
  last_seq: number;
}
