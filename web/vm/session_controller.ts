// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// web/vm/session_controller.ts — the Presentation Model.
//
// One class holds the state and behavior every substrate-ui shell needs.
// Views subscribe to snapshot updates and call actions; nothing else.
// No DOM, no dc-runtime, no framework primitives — Views come and go, the
// controller stays.
//
// Corresponds to Fowler's Presentation Model / MVVM's ViewModel / Cockburn's
// hexagonal core. The `SubstrateClient` port keeps the transport swappable.

import type {
  AssayArm,
  AssayReport,
  AssayRow,
  BackgroundTaskRow,
  RunRow,
  BundleRow,
  ConnectionState,
  LanguageView,
  ProducerNode,
  RecordEnvelope,
  Snapshot,
  SessionRow,
  TopologyGraph,
  TranscriptRow,
  TriggerEdge,
  WorkspaceRow,
} from "./types";
import type { SubstrateClient, Unsubscribe } from "./client";
import { emit as sddEmit } from "./instrumentation/sdd";
import { EnvelopeKind } from "./kinds";
import { setToolOutputMode, toggleToolOutputMode } from "./tool_output_mode";
import { SessionStatus, TaskStatus } from "./statuses.gen";
import { GUIDANCE_LEVEL_BUNDLES, HANDOFF_DEFAULT, HandoffPosition, LENGTH_DEFAULT, LengthPosition, TONE_DEFAULT, TonePosition } from "./controls.gen";
import type { EnvelopeKindValue } from "./kinds";
import { PaneDrawnConnection, RecordOpenedHow, RecordOpenedOutcome, SessionRenamedOutcome, Signal, TranscriptRowSkippedReason, TurnInterruptedTier, WorkspaceAddedOutcome, type SignalPayloads, ToolOutputModeSetCause } from "./signals.gen";

/** One slash command (UI sprint 162). */
interface SlashCommand {
  names: string[];
  usage: string;
  about: string;
  choices?: readonly string[];
  current?: () => string;
  run: (rest: string) => Promise<void> | void;
}

/** A slash command as the menu reads it. */
export interface SlashCatalogEntry {
  name: string;
  aliases: string[];
  usage: string;
  about: string;
  choices: string[] | null;
  current: string | null;
}

// Sprint 096 — every generated envelope kind must be classified here: `rendered` (handleEnvelope
// has a case that shows it) or `ignored` (bookkeeping the transcript does not show). The Record
// type makes tsc fail when the generator adds a kind this table does not name (TypeScript
// Handbook, exhaustiveness checking).
// Park.reason values on records before vocabulary v0.3, read as Returned.reason (§ K.3).
const LEGACY_PARK_REASONS: Record<string, string> = { final_answer: "replied", interrupt: "interrupted" };
// SessionEnded.reason on records before kernel K264: the turn cap wrote "timeout" (vocabulary.py
// LEGACY_SESSION_END_REASONS).
const LEGACY_SESSION_END_REASONS: Record<string, string> = { timeout: "turn_cap" };

const KIND_DISPOSITION: Record<EnvelopeKindValue, "rendered" | "ignored"> = {
  [EnvelopeKind.SessionStarted]: "rendered",
  [EnvelopeKind.BackgroundTaskEnded]: "rendered",
  // Kernel K327-K330 (vocabulary v0.14 § Z): a run in the caller's record, and a run's report in
  // its pane.
  [EnvelopeKind.TopologyRunStarted]: "rendered",
  [EnvelopeKind.TopologyRunEnded]: "rendered",
  [EnvelopeKind.ReportWritten]: "rendered",
  [EnvelopeKind.SessionChanged]: "rendered",
  // Kernel K282, UI sprint 129: a harness driver's tool calls, drawn as tool cards.
  [EnvelopeKind.HarnessToolCall]: "rendered",
  [EnvelopeKind.HarnessToolResult]: "rendered",
  [EnvelopeKind.UserMessage]: "rendered",
  [EnvelopeKind.ModelReply]: "rendered",
  [EnvelopeKind.FinalAnswer]: "rendered",
  [EnvelopeKind.ToolCall]: "rendered",
  [EnvelopeKind.ToolProgress]: "rendered",
  [EnvelopeKind.ToolResult]: "rendered",
  [EnvelopeKind.Park]: "rendered",
  [EnvelopeKind.Returned]: "rendered",
  [EnvelopeKind.SessionEnded]: "rendered",
  [EnvelopeKind.SessionWarning]: "rendered",
  [EnvelopeKind.TranscriptCompacted]: "rendered",
  [EnvelopeKind.InputBuildFailed]: "rendered",
  [EnvelopeKind.RunFinalised]: "rendered",
  [EnvelopeKind.PredicateQuarantined]: "rendered",
  [EnvelopeKind.ProducerEmittedInvalidEvent]: "rendered",
  // ProducerFailed: a model failure reaches the user as Returned{reason: model_error, detail}.
  // UI sprint 422: a hand write (K340) is drawn in the editor inspector's HISTORY, not the transcript.
  [EnvelopeKind.FileWritten]: "ignored",
  [EnvelopeKind.ProducerFailed]: "ignored",
  // ProducerCancelled: an interrupt reaches the user as Returned{reason: interrupted}.
  [EnvelopeKind.ProducerCancelled]: "ignored",
  [EnvelopeKind.PromptFragment]: "ignored",
  [EnvelopeKind.PromptComposed]: "ignored",
  // Kernel K310 (vocabulary § W): measurements of the turn, not part of the conversation.
  [EnvelopeKind.LanguageProfile]: "ignored",
  // Kernel sprint 554 (vocabulary § AI): the model's thinking, drawn as its own dimmed row (sprint 555).
  [EnvelopeKind.ModelThinking]: "rendered",
  [EnvelopeKind.ModelReplyFragment]: "rendered",
  [EnvelopeKind.LanguageDrift]: "ignored",
  [EnvelopeKind.InterruptRequested]: "ignored",
  [EnvelopeKind.SessionEndRequested]: "ignored",
  [EnvelopeKind.RunStarted]: "ignored",
  [EnvelopeKind.TriggerFired]: "ignored",
  [EnvelopeKind.ProducerStarted]: "ignored",
  [EnvelopeKind.ProducerCompleted]: "ignored",
  [EnvelopeKind.TerminationMatched]: "ignored",
  [EnvelopeKind.InjectionApplied]: "ignored",
};
const KIND_DISPOSITION_BY_VALUE: Record<string, string> = KIND_DISPOSITION;

type Listener = (snap: Snapshot) => void;

/** One typed signal the controller emits at a named call site. */
export interface ControllerEvent {
  tag: string;
  payload: Record<string, unknown>;
  at: number;
}

type EventListener = (ev: ControllerEvent) => void;

/** Session-create body per POST /api/session (piece B). */
export interface OpenSessionRequest {
  driver?: string;
  driverParams?: Record<string, unknown>;
  workspace?: string;
  workspaceShape?: string;
  bundle?: string;
  tools?: string[];
  name?: string;
  isolate?: boolean;
  /** UI sprint 143 (kernel K296): the Length and Tone positions; absent is the default. */
  length?: string;
  tone?: string;
}

/** ACK shape POST /api/session returns; only fields the controller reads. */
interface OpenSessionAck {
  session_id: string;
  name?: string | null;
  bundle?: string | null;
  workspace?: string | null;
  workspace_shape?: string | null;
  driver_params?: Record<string, unknown> | null;
  length?: string | null;
  tone?: string | null;
  handoff?: string | null;
}

interface ModelsRoster {
  models: string[];
  default: string;
  cli?: string[];
  cli_login_supported?: string[];
  cli_versions?: Record<string, {
    families: { id: string; label: string; default_pin: string | null; pins: { id: string; label: string }[] }[];
    default_family: string | null;
  }>;
  reasoning_levels?: Record<string, { levels: string[]; default: string | null; can_disable: boolean }>;
  ollama_cloud?: string[];
  ollama_local?: string[];
  testing?: string[];
}

interface SessionBuckets {
  live: RawSession[];
  parked: RawSession[];
  interrupted: RawSession[];
  ended: RawSession[];
}

interface RawSession {
  session_id: string;
  name?: string | null;
  driver?: string | null;
  workspace?: string | null;
  workspace_shape?: string | null;
  created_at?: number | null;
}

interface RecentWorkspaceRow {
  path: string;
  shape: string;
}

interface RawBundleRow {
  name: string;
  description?: string | null;
  slot_count?: number | null;
}

const EMPTY_SNAPSHOT: Snapshot = {
  sessionId: null,
  sessionName: null,
  driver: null,
  // Sprint 054: default to substrate's shipped `session` bundle so every
  // reveal-shell session opens with the bundle's system-prompt fragments
  // wired. `substrate/bundles.py` line 72 declares this as the canonical
  // daily-driver bundle. Callers can still override via openSession({bundle}).
  // UI sprint 132: no bundle picked means "auto": the daemon gives the session its model's
  // default guidance level.
  bundleSlug: null,
  length: null,
  tone: null,
  handoff: null,
  think: null,
  reasoningEffort: null,
  workspacePath: null,
  workspaceShape: null,
  turnIndex: 0,
  transcript: [],
  parkReason: null,
      turnFailure: null,
      backgroundTasks: [],
      runs: [],
      viewOnly: null,
  language: null,
  languageOff: false,
  languageEnabled: true,
  languageClearedSeq: -1,
  languageOpenTick: 0,
  endedReason: null,
  driverRoster: [],
  driverDefault: null,
  driverGroups: [],
  cliVersions: null,
  reasoningLevels: {},
  driverVersion: {},
  liveSessions: [],
  recentWorkspaces: [],
  bundleRoster: [],
  connection: PaneDrawnConnection.IDLE,
  lastError: null,
  topologyGraph: null,
  rawEnvelopes: [],
  progressByCallId: {},
  envelopeCount: 0,
  writeCount: 0,
  resultByCallId: {},
  envelopesVersion: 0,
  transcriptVersion: 0,
  progressVersion: 0,
  resultsVersion: 0,
  lastUserMessage: null,
  lastTurnEnd: null,
  turnToolCount: 0,
  turnLiveToolName: "",
};

/** Sprint 444 (roadmap r13 E10.0; the Architect, 2026-11-10: "Save every unsaved buffer when a message is sent,
 *  before the model starts"): what the step before a turn did. `saved` counts the files written; `refused` holds
 *  each file the server would not write, with the server's own reason (a file changed since it was read, a file
 *  that is not UTF-8). */
export interface BeforeTurnResult { saved: number; refused: { path: string; why: string }[] }
const NOTHING_SAVED: BeforeTurnResult = { saved: 0, refused: [] };
/** The step every turn awaits after its echo and before it is posted (`sendTurn`, the one place a turn is
 *  posted). The editor registers its save of the session's unsaved buffers (`web/app/editor/Centre.tsx`), so this
 *  module imports nothing from the editor (BLACKBOARD 2026-11-10, where the save hooks in). */
type BeforeTurn = (sessionId: string, paneId: number | null) => Promise<BeforeTurnResult>;
let beforeTurn: BeforeTurn | null = null;
export function setBeforeTurn(fn: BeforeTurn | null): void { beforeTurn = fn; }

/** Sprint 524: ms per frame the batch drain budgets before yielding to the next rAF. */
const BATCH_FRAME_BUDGET_MS = 8;

/** Sprint 526: each call's streaming output keeps at most this many lines in the page. */
const STREAM_LINE_LIMIT = 1000;

/** Sprint 723: the fewest taken slots before the envelope queue compacts (see `takeEnvelope`). */
const QUEUE_COMPACT_MIN = 1024;

/** Trim `text` to its last STREAM_LINE_LIMIT lines. Returns the trimmed text and how many
 *  lines were dropped. A partial last line (no trailing newline) counts as one of the kept lines. */
function trimStreamText(text: string): { text: string; droppedLines: number } {
  const lines = text.split("\n");
  if (lines.length <= STREAM_LINE_LIMIT + 1) return { text, droppedLines: 0 };
  const kept = lines.slice(lines.length - (STREAM_LINE_LIMIT + 1));
  return { text: kept.join("\n"), droppedLines: lines.length - (STREAM_LINE_LIMIT + 1) };
}

export class SessionController {
  /** Sprint 723: each controller owns its collections. They grow in place (see `flushBatch`), so two controllers
   *  must never share the empty snapshot's arrays and maps. */
  private snap: Snapshot = { ...EMPTY_SNAPSHOT, transcript: [], rawEnvelopes: [], progressByCallId: {}, resultByCallId: {} };
  /** Sprint 444: an echo's seq → the seq of its save warning, so the warning moves with the echo when the record's
   *  UserMessage replaces it. */
  private readonly saveWarnings = new Map<number, number>();
  /** Sprint 451 (roadmap r13 E10.2): the seqs of the echoes still waiting for their message on the record, in send
   *  order. A refused turn takes its echo out, so a later message with the same words never takes it. */
  private readonly waitingEchoes: number[] = [];
  /** Sprint 483: the turn submitted and not yet acknowledged. TURN_ACK is written when the turn's UserMessage reaches the
   *  stream (the kernel has the turn), or when the POST returns if that comes first, once. The POST returns only at the
   *  turn's end (the server's `turn_sync`), so acknowledging there broke T6 on any turn longer than its 10 s window. */
  private ackPending: { sessionId: string; turnIndex: number } | null = null;
  private readonly listeners = new Set<Listener>();
  private readonly eventListeners = new Set<EventListener>();
  private unsubscribeStream: Unsubscribe | null = null;
  private lastSeq = -1;
  /** The seqs in `rawEnvelopes`, so a replayed envelope is found without a scan (sprint 338, plan row
   *  F3, F335); cleared wherever `rawEnvelopes` is. */
  private readonly seenSeqs = new Set<number>();
  /** Sprint 524: seqs that produced a transcript row, maintained by `appendTranscript`;
   *  read by `noteSkipped` in place of the O(n) `transcript.some()` scan. */
  private readonly rowSeqs = new Set<number>();
  /** Sprint 524: queued envelopes awaiting the next batch drain. Sprint 723: a drain takes from `queueHead`, the
   *  index of the oldest envelope still waiting, and never `shift()`s: `Array.prototype.shift` moves every element
   *  behind the first, so draining a backlog of N envelopes one by one cost N squared moves (a long session's
   *  backlog is its whole record). Taken slots are set to undefined; `takeEnvelope` compacts. */
  private envelopeQueue: ({ sessionId: string; env: RecordEnvelope } | undefined)[] = [];
  private queueHead = 0;
  /** Sprint 723: which in-place collections the batch in progress has changed (see `flushBatch`). */
  private dirtyEnvelopes = false;
  private dirtyTranscript = false;
  private dirtyProgress = false;
  private dirtyResults = false;
  /** Sprint 524: the rAF id of the pending drain callback, or null if none is scheduled. */
  private batchRafId: number | null = null;
  /** Sprint 524: true while `drainBatch` is processing; `patch` suppresses listeners during a drain. */
  private draining = false;
  /** Chunk buffer for ToolProgress during a batch drain; keyed by callKey, joined at flush. */
  private batchChunks: Map<string, string[]> | null = null;
  /** Sprint 532: per-batch signal accumulators. One STREAM_BATCH_FOLDED and at most one
   *  TRANSCRIPT_ROWS_SKIPPED are emitted per frame batch in place of the per-envelope
   *  STREAM_ENVELOPE_APPENDED and TRANSCRIPT_ROW_SKIPPED. `batchFirstSeq`/`batchLastSeq`/`batchSkipLastSeq`
   *  are -1 until an envelope with a numeric seq is seen. */
  private batchAppendCount = 0;
  private batchFirstSeq = -1;
  private batchLastSeq = -1;
  private batchSkipCount = 0;
  private batchSkipReasons: Record<string, number> = {};
  private batchSkipLastSeq = -1;
  /** Sprint 530: outstanding tool calls in the current turn, for `turnLiveToolName`. */
  private activityOutstanding = new Map<string, string>();
  /** callId → callKey of the ToolCall currently open under that id (UI sprint 101). */
  private openCallKey = new Map<string, string>();
  /** UI sprint 129: a harness call's tool name by call id, for its result row. */
  private harnessToolNames = new Map<string, string>();
  /** Sprint 555: a thinking step's transcript row seq, keyed `turn:step`, so its chunks fold
   *  into one dimmed row (kernel sprint 554 emits one frame under 64 KiB, several above it). */
  private thinkingRowSeq = new Map<string, number>();
  private replyRowSeq = new Map<string, number>();
  /** UI sprint 105: the refresh timer that runs while a background task is running. */
  private tasksTimer: ReturnType<typeof setTimeout> | null = null;
  private runsTimer: ReturnType<typeof setTimeout> | null = null;
  // UI sprint 183: the delegate children this pane has announced, and the open delegate calls with
  // their record time (a child created at or after an open call's time is that call's).
  private childrenSeen = new Set<string>();
  private delegateCalls = new Map<string, number>();
  private childrenTimer: ReturnType<typeof setTimeout> | null = null;
  private languageTimer: ReturnType<typeof setTimeout> | null = null;
  /** Numbers each language fetch; only the latest one's view is applied. */
  private languageRequest = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private endedEmittedFor: string | null = null;
  // The last compaction cut shown, so a repeated cut adds no row (session vocabulary § S.4).
  private lastCompactionCut: string | null = null;
  /** Sprint 085 followup — subset of driverGroups.cli that the
   *  AuthPromptCard supports (server sends cli_login_supported).
   *  pickDriver only fires the card for names in this list. */
  private cliLoginSupported: string[] = [];

  /** The pane this controller serves, set by PaneRegistry.spawn; stamped on every record it emits
   *  (vocabulary v0.7 record context). Null for a controller no registry spawned (tests, vm_smoke). */
  paneId: number | null = null;

  constructor(private readonly client: SubstrateClient) {}

  // ── read side ────────────────────────────────────────────────────────
  snapshot(): Snapshot { return this.snap; }

  subscribe(listener: Listener): Unsubscribe {
    this.listeners.add(listener);
    listener(this.snap);
    return () => { this.listeners.delete(listener); };
  }

  /** Subscribe to typed events (`SESSION_OPEN_ACKED`,
   * `TURN_SUBMITTED`, etc.). Every shell that forwards to an SDD sink
   * plugs in here. Every emission fires at exactly one call site. */
  onEvent(listener: EventListener): Unsubscribe {
    this.eventListeners.add(listener);
    return () => { this.eventListeners.delete(listener); };
  }

  private emit<K extends Signal>(tag: K, payload: SignalPayloads[K]): void {
    // The tag and payload are typed from the vocabulary (web/vm/signals.gen.ts).
    sddEmit(tag, payload, { pane_id: this.paneId });
    const event: ControllerEvent = { tag, payload, at: Date.now() };
    for (const listener of this.eventListeners) listener(event);
  }

  // ── boot loaders ────────────────────────────────────────────────────
  async loadDriverRoster(): Promise<void> {
    const result = await this.client.fetchJson<ModelsRoster>("/api/models");
    if (!result.ok) { this.patch({ lastError: `driver_roster: ${result.detail}` }); return; }
    // `deterministic` is a dev/CI stand-in with no reasoning ability;
    // it does not belong in a user-facing driver picker. It stays
    // available server-side for harness pins (?driver=deterministic).
    const rawModels = Array.isArray(result.data.models) ? result.data.models : [];
    const roster = rawModels.filter((m) => m !== "deterministic");
    const rawDefault = typeof result.data.default === "string" ? result.data.default : null;
    const defaultDriver = rawDefault === "deterministic" ? (roster[0] ?? null) : rawDefault;
    // Sprint 084 — grouped roster for the sectioned picker. Server returns
    // cli / ollama_cloud / ollama_local / testing arrays alongside the flat
    // `models` list. Groups render as headers in the dropdown; empty groups
    // drop out. Legacy `driverRoster` stays flat for pickDriver + other
    // consumers that expect a bare list.
    const cli = Array.isArray(result.data.cli) ? result.data.cli : [];
    const cliLoginSupported = Array.isArray(result.data.cli_login_supported)
      ? result.data.cli_login_supported : cli;
    const ollamaCloud = Array.isArray(result.data.ollama_cloud) ? result.data.ollama_cloud : [];
    const ollamaLocal = Array.isArray(result.data.ollama_local) ? result.data.ollama_local : [];
    const driverGroups = [
      { label: "cli agents", entries: cli },
      { label: "ollama · cloud", entries: ollamaCloud },
      { label: "ollama · local", entries: ollamaLocal },
    ].filter((grp) => grp.entries.length > 0);
    this.cliLoginSupported = cliLoginSupported;
    // Sprint 087 — per-CLI curated version catalog. Only CLIs installed
    // on this box (and thus present in `cli`) appear here.
    const cliVersions = (result.data.cli_versions && typeof result.data.cli_versions === "object")
      ? result.data.cli_versions
      : null;
    const reasoningLevels = (result.data.reasoning_levels && typeof result.data.reasoning_levels === "object")
      ? result.data.reasoning_levels
      : {};
    this.patch({ driverRoster: roster, driverDefault: defaultDriver, driverGroups, cliVersions, reasoningLevels });
    this.emit(Signal.DRIVER_ROSTER_LOADED, { count: roster.length, default: defaultDriver });
  }

  /** Sprint 087 — record which model version to run for a CLI. The
   *  choice is scoped by CLI name because two CLIs may share a version
   *  id ("gpt-5" is a codex value AND a cursor-agent value). openSession
   *  reads snap.driverVersion[driver] and folds it into
   *  driver_params.driver_version. Passing null clears the pick and the
   *  server falls back to the CLI's default_version. */
  pickDriverVersion(driver: string, versionId: string | null): void {
    const next = { ...this.snap.driverVersion };
    if (versionId == null) delete next[driver];
    else next[driver] = versionId;
    this.patch({ driverVersion: next });
    this.emit(Signal.DRIVER_VERSION_PICKED, { driver, version: versionId });
  }

  async loadLiveSessions(): Promise<void> {
    const result = await this.client.fetchJson<SessionBuckets>("/api/session");
    if (!result.ok) { this.patch({ lastError: `sessions: ${result.detail}` }); return; }
    const rows: SessionRow[] = [];
    for (const s of result.data.live ?? []) rows.push(rowFrom(s, "live"));
    for (const s of result.data.parked ?? []) rows.push(rowFrom(s, "parked"));
    for (const s of result.data.interrupted ?? []) rows.push(rowFrom(s, "interrupted"));
    for (const s of result.data.ended ?? []) rows.push(rowFrom(s, "ended"));
    this.patch({ liveSessions: rows });
    this.emit(Signal.SESSIONS_LOADED, { count: rows.length });
  }

  /** Fetch the record's topology graph off /api/records/<name>/topology_graph.
   * `recordName` is `s_<session_id>` for a session record. Silent 404
   * leaves `topologyGraph` at its previous value. */
  async loadTopologyGraph(recordName: string): Promise<void> {
    if (!recordName) return;
    const result = await this.client.fetchJson<Record<string, unknown>>(
      `/api/records/${encodeURIComponent(recordName)}/topology_graph`,
    );
    if (!result.ok) { return; }
    const raw = result.data ?? {};
    const producersRaw = Array.isArray((raw as { producers?: unknown[] }).producers)
      ? ((raw as { producers: unknown[] }).producers) : [];
    const triggersRaw = Array.isArray((raw as { triggers?: unknown[] }).triggers)
      ? ((raw as { triggers: unknown[] }).triggers) : [];
    const producers: ProducerNode[] = producersRaw.map((p) => {
      const row = p as { kind?: string; emits?: string[]; initial?: boolean; is_initial?: boolean; deterministic?: boolean };
      return {
        kind: String(row.kind ?? "?"),
        emits: Array.isArray(row.emits) ? row.emits.map((e) => String(e)) : [],
        // Server uses `is_initial`; older shapes used `initial`. Accept both.
        initial: !!(row.is_initial ?? row.initial),
        deterministic: !!row.deterministic,
      };
    });
    const triggers: TriggerEdge[] = triggersRaw.map((t, idx) => {
      const row = t as { id?: string; on?: string | string[]; on_kind?: string; kind?: string; starts?: string; policy?: string };
      // Server sends `on` as an array of event kinds (`["substrate.RunStarted"]`).
      // Older shapes used a scalar `on_kind`. Handle both.
      let onKind: string;
      if (Array.isArray(row.on)) onKind = row.on.join(", ");
      else if (typeof row.on === "string") onKind = row.on;
      else if (typeof row.on_kind === "string") onKind = row.on_kind;
      else onKind = String(row.kind ?? "?");
      return {
        id: String(row.id ?? `trigger_${idx}`),
        onKind,
        on: Array.isArray(row.on) ? row.on.map((k) => String(k)) : onKind.split(", ").filter(Boolean),
        starts: String(row.starts ?? "?"),
        policy: String(row.policy ?? ""),
      };
    });
    const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x)) : []);
    const views = strings((raw as { views?: unknown }).views);
    const termination = strings((raw as { termination?: unknown }).termination);
    const routesRaw = (raw as { routes?: unknown }).routes;
    const routes = (Array.isArray(routesRaw) ? routesRaw : []).map((r) => {
      const row = r as { id?: string; slot?: string };
      return { id: String(row.id ?? "?"), slot: String(row.slot ?? "?") };
    });
    const outside = strings((raw as { outside?: unknown }).outside);
    const exports = strings((raw as { exports?: unknown }).exports);
    const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {});
    const baseline = obj((raw as { baseline?: unknown }).baseline);
    const config = obj((raw as { config?: unknown }).config);
    this.patch({ topologyGraph: { producers, triggers, views, termination, routes, outside, exports, baseline, config } });
    this.emit(Signal.TOPOLOGY_LOADED, { producer_count: producers.length, trigger_count: triggers.length });
  }

  /** The machine's assays, from /api/assays. Returned to the page that asked; the listing is the
   * machine's, not this pane's, so it is not kept in the snapshot. */
  async loadAssays(): Promise<AssayRow[]> {
    const result = await this.client.fetchJson<unknown[]>("/api/assays");
    if (!result.ok) { this.patch({ lastError: `assays: ${result.detail}` }); return []; }
    const rows = (Array.isArray(result.data) ? result.data : []).filter(isRecord).map(assayRowFrom);
    this.emit(Signal.ASSAYS_LOADED, { count: rows.length });
    return rows;
  }

  /** One assay's report, from /api/assay/<name>; null when the server has none by that name. */
  async loadAssayReport(name: string): Promise<AssayReport | null> {
    const result = await this.client.fetchJson<Record<string, unknown>>(`/api/assay/${encodeURIComponent(name)}`);
    if (!result.ok) { this.patch({ lastError: `assay ${name}: ${result.detail}` }); return null; }
    const report = assayReportFrom(result.data);
    this.emit(Signal.ASSAY_REPORT_LOADED, { name: report.name, arms: report.arms.length });
    return report;
  }

  async loadRecentWorkspaces(): Promise<void> {
    const result = await this.client.fetchJson<RecentWorkspaceRow[]>("/api/workspaces");
    if (!result.ok) {
      // /api/workspaces is optional on the server side; a 404 leaves the
      // recentWorkspaces empty rather than surfacing an error.
      return;
    }
    const rows: WorkspaceRow[] = Array.isArray(result.data)
      ? result.data.filter((r): r is RecentWorkspaceRow => !!r && typeof r.path === "string")
        .map((r) => ({ path: r.path, shape: r.shape ?? "flat" }))
      : [];
    this.patch({ recentWorkspaces: rows });
    this.emit(Signal.WORKSPACES_LOADED, { count: rows.length });
  }

  /** Sprint 086 — POST /api/workspaces {path}. Server appends the path
   *  to ~/.substrate/recent-workspaces.json (LRU, dedup) after classifying
   *  its shape. Response carries the fresh workspace list, which this
   *  patches into snapshot.recentWorkspaces on success. */
  async addWorkspace(path: string): Promise<void> {
    const result = await this.client.fetchJson<{ ok: boolean; workspaces?: RecentWorkspaceRow[] }>(
      // F361: the client encodes the body; encoding it here as well sent a JSON string the server
      // refused (400), so no folder from "choose folder…" or the records page reached the recents.
      "/api/workspaces", { method: "POST", body: { path } },
    );
    const added = result.ok && !!result.data?.ok;
    if (this.paneId !== null) this.emit(Signal.WORKSPACE_ADDED, { pane_id: this.paneId, outcome: added ? WorkspaceAddedOutcome.ADDED : WorkspaceAddedOutcome.REFUSED });
    if (!added) return;
    const rows: WorkspaceRow[] = Array.isArray(result.data.workspaces)
      ? result.data.workspaces.filter((r): r is RecentWorkspaceRow => !!r && typeof r.path === "string")
        .map((r) => ({ path: r.path, shape: r.shape ?? "flat" }))
      : [];
    this.patch({ recentWorkspaces: rows });
  }

  /** Sprint 086 — GET /api/sessions/by-workspace?path=&offset=&limit=.
   *  Newest-first paginated session list for one workspace. Returns
   *  {rows: SessionRow[], total, offset, limit}. Does not touch
   *  Snapshot; the caller owns pagination state. */
  async loadSessionsByWorkspace(
    workspacePath: string, offset: number, limit: number,
  ): Promise<{ rows: SessionRow[]; total: number; offset: number; limit: number }> {
    const url = `/api/sessions/by-workspace?path=${encodeURIComponent(workspacePath)}`
      + `&offset=${offset}&limit=${limit}`;
    return this.fetchPaged(url, offset, limit);
  }

  private async fetchPaged(
    url: string, offset: number, limit: number,
  ): Promise<{ rows: SessionRow[]; total: number; offset: number; limit: number }> {
    const result = await this.client.fetchJson<{ rows: RawSession[]; total: number; offset: number; limit: number }>(url);
    if (!result.ok) return { rows: [], total: 0, offset, limit };
    const raw = result.data;
    const rows = Array.isArray(raw.rows)
      ? raw.rows.map((s) => rowFrom(s, (s as unknown as { status?: SessionRow["status"] }).status ?? "ended"))
      : [];
    return { rows, total: raw.total ?? 0, offset: raw.offset ?? offset, limit: raw.limit ?? limit };
  }

  async loadBundleRoster(): Promise<void> {
    const result = await this.client.fetchJson<RawBundleRow[]>("/api/bundles");
    if (!result.ok) { this.patch({ lastError: `bundle_roster: ${result.detail}` }); return; }
    const raw = Array.isArray(result.data) ? result.data : [];
    const rows: BundleRow[] = raw
      .filter((r): r is RawBundleRow => !!r && typeof r.name === "string")
      .map((r) => ({
        name: r.name,
        description: typeof r.description === "string" ? r.description : "",
        slotCount: typeof r.slot_count === "number" ? r.slot_count : 0,
      }));
    this.patch({ bundleRoster: rows });
    this.emit(Signal.BUNDLE_ROSTER_LOADED, { count: rows.length });
  }

  // ── session lifecycle ───────────────────────────────────────────────
  async openSession(request: OpenSessionRequest = {}): Promise<void> {
    if (this.snap.sessionId) return;
    // A session runs the model the user picked, never the roster's default or a stand-in: with
    // no driver picked, nothing opens.
    const driver = request.driver ?? this.snap.driver;
    if (!driver) return;
    const body: Record<string, unknown> = { driver };
    // Sprint 087 — fold the per-CLI version pick into driver_params
    // before the request goes out. An explicit driver_params.driver_version
    // from the caller wins; otherwise snap.driverVersion[driver] fills it
    // in. The server's daemon_driver_resolver reads params.driver_version
    // and appends the corresponding flag to the CLI argv.
    const chosenVersion = this.snap.driverVersion[driver];
    const params: Record<string, unknown> = { ...(request.driverParams ?? {}) };
    if (chosenVersion && params.driver_version == null) {
      params.driver_version = chosenVersion;
    }
    // Sprint 553: a thinking pick made before the session opened rides the open. An explicit
    // request.driverParams.think wins; the snapshot holds the tri-state pick.
    if (this.snap.think !== null && params.think == null) params.think = this.snap.think;
    if (this.snap.reasoningEffort !== null && params.reasoning_effort == null) params.reasoning_effort = this.snap.reasoningEffort;
    if (Object.keys(params).length > 0) body.driver_params = params;
    // Sprint 086 followup — the picker sets snap.workspacePath via
    // pickWorkspace when the user picks a real folder. Fall back to
    // that if the caller passed no explicit request.workspace, so a
    // sendTurn() with no args opens the session in the picked folder
    // instead of substrate's default per-session sandbox.
    const workspace = request.workspace ?? this.snap.workspacePath ?? undefined;
    if (workspace) body.workspace = workspace;
    if (request.workspaceShape) body.workspace_shape = request.workspaceShape;
    const bundle = request.bundle ?? this.snap.bundleSlug;
    if (bundle) body.bundle = bundle;
    const length = request.length ?? this.snap.length;
    if (length) body.length = length;
    const tone = request.tone ?? this.snap.tone;
    if (tone) body.tone = tone;
    if (this.snap.handoff) body.handoff = this.snap.handoff;
    if (request.tools) body.tools = request.tools;
    // UI sprint 145: a name given in the top bar before the session opened goes with the open.
    const name = request.name ?? this.snap.sessionName;
    if (name) body.name = name;
    if (request.isolate) body.isolate = request.isolate;
    this.patch({ connection: PaneDrawnConnection.CONNECTING, lastError: null, driver });
    this.emit(Signal.SESSION_OPEN_REQUESTED, { driver, workspace: request.workspace ?? null, bundle: request.bundle ?? null });
    const result = await this.client.fetchJson<OpenSessionAck>("/api/session", { method: "POST", body });
    if (!result.ok) {
      this.patch({ connection: PaneDrawnConnection.CLOSED, lastError: `session_open: ${result.detail}` });
      this.emit(Signal.SESSION_OPEN_REFUSED, { failure_class: result.failureClass, detail: result.detail });
      return;
    }
    const ack = result.data;
    this.lastSeq = -1;
    this.seenSeqs.clear();
    this.rowSeqs.clear();
    this.cancelPendingBatch();
    this.waitingEchoes.length = 0;
    this.openCallKey.clear();
    this.activityOutstanding.clear();
    this.harnessToolNames.clear();
    this.thinkingRowSeq.clear();
    this.replyRowSeq.clear();
    this.endedEmittedFor = null;
    this.lastCompactionCut = null;
    // Sprint 085b follow-up: AuthPrompt rows persist across session boundaries
    // as a receipt that the user authenticated a CLI. Every other row type
    // is session-bound and clears with the session.
    const carryOver = this.snap.transcript.filter((row) => row.kind === "AuthPrompt");
    this.patch({
      sessionId: ack.session_id,
      sessionName: ack.name ?? null,
      driver,
      bundleSlug: ack.bundle ?? null,
      workspacePath: ack.workspace ?? null,
      workspaceShape: ack.workspace_shape ?? null,
      turnIndex: 0,
      transcript: carryOver,
      rawEnvelopes: [],
      progressByCallId: {},
      envelopeCount: 0,
      writeCount: 0,
      resultByCallId: {},
      lastUserMessage: null,
      lastTurnEnd: null,
      turnToolCount: 0,
      turnLiveToolName: "",
      parkReason: null,
      turnFailure: null,
      backgroundTasks: [],
      runs: [],
      viewOnly: null,
      language: null,
      languageOff: false,
      languageEnabled: true,
      languageClearedSeq: -1,
      languageOpenTick: 0,
      // Sprint 553: the thinking switch as the open left it. A pre-session pick rode the POST and
      // the server echoes it back in the ack's driver_params; a non-bool reads as "auto".
      think: typeof ack.driver_params?.think === "boolean" ? ack.driver_params.think : null,
      reasoningEffort: typeof ack.driver_params?.reasoning_effort === "string" ? ack.driver_params.reasoning_effort : null,
      endedReason: null,
    });
    this.attachStream(ack.session_id);
    // No graph fetch here: a fresh session has no record until its first turn, so the request
    // 404'd on every open (UI sprint 107). The SessionStarted handler fetches it once it exists.
    this.emit(Signal.SESSION_OPEN_ACKED, { session_id: ack.session_id, name: ack.name ?? null, driver });
  }

  /** UI sprint 105: reload this session's background tasks; keep polling every 3 s while any runs. */
  async refreshTasks(): Promise<void> {
    const sessionId = this.snap.sessionId;
    if (!sessionId) return;
    const result = await this.client.fetchJson<{ tasks: BackgroundTaskRow[] }>(
      `/api/session/${encodeURIComponent(sessionId)}/tasks`,
    );
    if (!result.ok || this.snap.sessionId !== sessionId) return;
    const tasks = result.data?.tasks ?? [];
    this.patch({ backgroundTasks: tasks });
    if (this.tasksTimer) { clearTimeout(this.tasksTimer); this.tasksTimer = null; }
    if (tasks.some((t) => t.status === TaskStatus.RUNNING)) {
      this.tasksTimer = setTimeout(() => { this.tasksTimer = null; void this.refreshTasks(); }, 3000);
    }
  }

  /** UI sprint 182: the runs this session started, as the server's run table holds them. While one
   *  runs, read again every 2 s, so the caller's rows show a run ending before the caller's model
   *  is told (which waits for the caller's next step). */
  async refreshRuns(): Promise<void> {
    const sessionId = this.snap.sessionId;
    if (!sessionId) return;
    const result = await this.client.fetchJson<{ runs: RunRow[] }>(
      `/api/session/${encodeURIComponent(sessionId)}/runs`,
    );
    if (!result.ok || this.snap.sessionId !== sessionId) return;
    const runs = result.data?.runs ?? [];
    this.patch({ runs });
    if (this.runsTimer) { clearTimeout(this.runsTimer); this.runsTimer = null; }
    if (runs.some((r) => r.running)) {
      this.runsTimer = setTimeout(() => { this.runsTimer = null; void this.refreshRuns(); }, 2000);
    }
  }

  /** UI sprint 183: the session's delegate children (kernel K333). A child created at or after
   *  an open delegate call's record time is announced once, and the shell opens its pane. Read
   *  every 500 ms while a delegate call is open, and once more after it returns. */
  async refreshChildren(since?: number): Promise<void> {
    const sessionId = this.snap.sessionId;
    if (!sessionId) return;
    const result = await this.client.fetchJson<{ children: { session_id: string; driver: string; created_at: number }[] }>(
      `/api/session/${encodeURIComponent(sessionId)}/children`,
    );
    if (!result.ok || this.snap.sessionId !== sessionId) return;
    const from = Math.min(since ?? Infinity, ...this.delegateCalls.values());
    for (const c of result.data?.children ?? []) {
      if (this.childrenSeen.has(c.session_id) || c.created_at < from) continue;
      this.childrenSeen.add(c.session_id);
      this.emit(Signal.DELEGATE_CHILD_STARTED, { session_id: c.session_id, driver: c.driver });
    }
    if (this.childrenTimer) { clearTimeout(this.childrenTimer); this.childrenTimer = null; }
    if (this.delegateCalls.size) {
      this.childrenTimer = setTimeout(() => { this.childrenTimer = null; void this.refreshChildren(); }, 500);
    }
  }

  /** UI sprint 182: stop a run this session started. Its session ends `caller_stop`. */
  async stopRun(runId: string): Promise<void> {
    const sessionId = this.snap.sessionId;
    if (!sessionId) return;
    const result = await this.client.fetchJson<{ runs: RunRow[] }>(
      `/api/session/${encodeURIComponent(sessionId)}/runs/${encodeURIComponent(runId)}/stop`,
      { method: "POST", body: {} },
    );
    if (!result.ok) {
      this.controlRow(`run ${runId}: ${String(result.detail)}`, false);
      return;
    }
    this.patch({ runs: result.data?.runs ?? this.snap.runs });
    this.emit(Signal.RUN_STOP_REQUESTED, { run_id: runId });
    void this.refreshRuns();
  }

  /** UI sprint 182: a line in this pane's transcript from the shell (a run pane that could not open). */
  noteLine(text: string): void { this.controlRow(text, true); }

  /** UI sprint 182: show a run's session in this pane. Its topology writes its messages, so the
   *  pane refuses typing and says why. */
  async attachRun(recordRoot: string, topology: string, runId: string): Promise<void> {
    await this.attachRecordRoot(recordRoot, RecordOpenedHow.RUN);
    // The run's own SessionStarted names its worktree; until then the pane names no workspace.
    this.patch({
      viewOnly: `view only: the ${topology} writes this session's messages`,
      sessionName: `${topology} ${runId}`,
      workspacePath: null,
      workspaceShape: null,
    });
  }

  /** UI sprint 169: fetch the kernel's language view of this session's record. Calls within
   *  200 ms collapse to one (a record's backlog replays many Returned events at attach). */
  refreshLanguage(): void {
    if (this.languageTimer) clearTimeout(this.languageTimer);
    this.languageTimer = setTimeout(() => {
      this.languageTimer = null;
      void this.loadLanguage();
    }, 200);
  }

  private async loadLanguage(): Promise<void> {
    const sessionId = this.snap.sessionId;
    if (!sessionId) return;
    const request = ++this.languageRequest;
    const result = await this.client.fetchJson<LanguageView>(
      `/api/session/${encodeURIComponent(sessionId)}/language`,
    );
    // A slower, earlier fetch must not replace a later one's view.
    if (request !== this.languageRequest) return;
    if (!result.ok || this.snap.sessionId !== sessionId || !result.data) return;
    this.patch({ language: result.data });
  }

  /** UI sprint 105: stop one background task from the app; the model hears about it. */
  async stopTask(taskId: string): Promise<void> {
    const sessionId = this.snap.sessionId;
    if (!sessionId) return;
    this.emit(Signal.TASK_STOP_REQUESTED, { session_id: sessionId, task_id: taskId });
    await this.client.fetchJson<unknown>(
      `/api/session/${encodeURIComponent(sessionId)}/tasks/${encodeURIComponent(taskId)}/stop`,
      { method: "POST" },
    );
    await this.refreshTasks();
  }

  async sendTurn(text: string, opts: { skill?: string; driverCommand?: boolean; attachments?: { kind: string; label: string; ref: string; span?: number[]; text?: string }[]; onRefused?: () => void } = {}): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (this.snap.viewOnly) {
      this.controlRow(this.snap.viewOnly, true);
      this.emit(Signal.TURN_REFUSED_VIEW_ONLY, {});
      return;
    }
    if (!this.snap.sessionId) await this.openSession();
    const sessionId = this.snap.sessionId;
    if (!sessionId) return;
    // Resuming an ended session: reopen the stream after the last seq we
    // hold (past the old RunFinalised, so the server keeps it open) before
    // the turn posts, so the resumed turn streams in live.
    if (this.snap.endedReason != null) {
      this.patch({ endedReason: null });
      this.attachStream(sessionId);
    }
    // Local echo first so the shell never looks hung during a slow round-trip.
    // Sprint 451: the echo's seq is its identity, so it is unique among the transcript's rows, with the two seqs below
    // it free for its refusal and save warnings (two messages sent in one millisecond had shared one).
    let echoSeq = -Math.round(Date.now());
    while (this.snap.transcript.some((row) => row.seq === echoSeq || row.seq === echoSeq - 1 || row.seq === echoSeq - 2)) echoSeq -= 3;
    this.appendTranscript({
      seq: echoSeq,
      kind: EnvelopeKind.UserMessage,
      role: "user",
      text: trimmed,
      ...(opts.attachments?.length ? { attachments: opts.attachments } : {}),
    });
    this.waitingEchoes.push(echoSeq);
    const turnIndex = this.snap.turnIndex;
    this.patch({ turnIndex: turnIndex + 1, parkReason: null, turnFailure: null });
    const attachments = opts.attachments ?? [];
    // Sprint 444 (roadmap r13 E10.0): the session's unsaved buffers are saved before the turn is posted, so the model
    // reads what the person sees. A save refused as stale leaves its file unwritten, is named under the message, and
    // the message still goes.
    const before = beforeTurn
      ? await beforeTurn(sessionId, this.paneId).catch((e: unknown): BeforeTurnResult => ({ saved: 0, refused: [{ path: "", why: `the save before sending failed: ${String(e)}` }] }))
      : NOTHING_SAVED;
    if (before.refused.length) {
      const warningSeq = echoSeq - 2;
      this.saveWarnings.set(echoSeq, warningSeq);
      this.appendTranscript({ seq: warningSeq, kind: "SaveRefused", role: "warning", text: `not saved before sending: ${before.refused.map((r) => r.why).join("; ")}` });
    }
    this.emit(Signal.TURN_SUBMITTED, { session_id: sessionId, turn_index: turnIndex, text_length: trimmed.length, attachments: attachments.length, saved: before.saved });
    this.ackPending = { sessionId, turnIndex };
    const result = await this.client.fetchJson<unknown>(
      `/api/session/${encodeURIComponent(sessionId)}/turn`,
      {
        method: "POST",
        body: opts.skill
          ? { text: trimmed, skill: opts.skill }
          : opts.driverCommand
            ? { text: trimmed, driver_command: true }
            : attachments.length ? { text: trimmed, attachments } : { text: trimmed },
      },
    );
    if (!result.ok) {
      // Sprint 451: the refused echo waits for nothing; it stays where it is, with its warning under it. The kernel
      // took no turn, so the turn count goes back (the next TURN_SUBMITTED.turn_index is the record's next).
      const waiting = this.waitingEchoes.indexOf(echoSeq);
      if (waiting >= 0) this.waitingEchoes.splice(waiting, 1);
      if (this.snap.turnIndex === turnIndex + 1) this.patch({ turnIndex });
      this.appendTranscript({
        seq: echoSeq - 1,
        kind: "TurnError",
        role: "warning",
        text: `turn refused: ${result.detail}`,
      });
      this.patch({ turnFailure: { detail: String(result.detail), atT: Date.now() / 1000 } });
      if (this.ackPending?.turnIndex === turnIndex) this.ackPending = null;
      this.emit(Signal.TURN_REFUSED, { failure_class: result.failureClass, detail: result.detail });
      opts.onRefused?.();
    } else if (this.ackPending?.turnIndex === turnIndex) {
      this.ackPending = null;
      this.emit(Signal.TURN_ACK, { session_id: sessionId });
    }
  }

  /** Attach to an existing session (opened by another client or by an
   * earlier boot). Replays every envelope from seq 0 so the visible
   * transcript is the record's full history, then follows live. */
  /** Phase 8 item 4: attach to a delegate child record given its
   * filesystem path (from ToolResult.payload.child_root). Replays the
   * child's envelopes into the snapshot the same way `attachExisting`
   * does for a session. The pane's descent stack governs which record
   * feeds the transcript. */
  /** Attach a run record read-only. `how` is the path that asked (RECORD_OPENED, sprint 371), which
   *  is written once: attached when the record's stream opens, refused when it errors or closes first
   *  (a missing record's 404 closes the EventSource). */
  async attachRecordRoot(recordRoot: string, how: RecordOpenedHow): Promise<void> {
    if (this.unsubscribeStream) { this.unsubscribeStream(); this.unsubscribeStream = null; }
    this.lastSeq = -1;
    this.seenSeqs.clear();
    this.rowSeqs.clear();
    this.cancelPendingBatch();
    this.waitingEchoes.length = 0;
    this.openCallKey.clear();
    this.activityOutstanding.clear();
    this.harnessToolNames.clear();
    this.thinkingRowSeq.clear();
    this.replyRowSeq.clear();
    this.endedEmittedFor = null;
    this.lastCompactionCut = null;
    this.patch({
      sessionId: null,
      sessionName: recordRoot,
      turnIndex: 0,
      transcript: [],
      rawEnvelopes: [],
      progressByCallId: {},
      envelopeCount: 0,
      writeCount: 0,
      resultByCallId: {},
      lastUserMessage: null,
      lastTurnEnd: null,
      turnToolCount: 0,
      turnLiveToolName: "",
      parkReason: null,
      turnFailure: null,
      backgroundTasks: [],
      runs: [],
      viewOnly: null,
      language: null,
      languageOff: false,
      languageEnabled: true,
      languageClearedSeq: -1,
      languageOpenTick: 0,
      think: null,
      reasoningEffort: null,
      endedReason: null,
      connection: PaneDrawnConnection.CONNECTING,
    });
    this.emit(Signal.CHILD_RECORD_ATTACH_REQUESTED, { record_root: recordRoot });
    let opened = false;
    const decide = (outcome: RecordOpenedOutcome) => {
      if (opened) return;
      opened = true;
      if (this.paneId !== null) this.emit(Signal.RECORD_OPENED, { pane_id: this.paneId, how, outcome });
    };
    this.unsubscribeStream = this.client.streamRecordByPath(recordRoot, -1, {
      onOpen: () => { this.patch({ connection: PaneDrawnConnection.CONNECTED }); this.emit(Signal.STREAM_ATTACHED, { record_root: recordRoot }); decide(RecordOpenedOutcome.ATTACHED); },
      onEnvelope: (env) => this.handleEnvelope(recordRoot, env),
      onClose: () => { this.patch({ connection: PaneDrawnConnection.CLOSED }); this.emit(Signal.STREAM_CLOSED, { record_root: recordRoot }); decide(RecordOpenedOutcome.REFUSED); },
      onError: () => { this.patch({ connection: PaneDrawnConnection.RECONNECTING }); this.emit(Signal.STREAM_RECONNECTING, { record_root: recordRoot }); decide(RecordOpenedOutcome.REFUSED); },
    });
  }

  /** Plan-named alias for `attachExisting`. Kept for the two-shell
   * parity harness which reads action names off the plan doc. */
  async openRecord(sessionId: string): Promise<void> { return this.attachExisting(sessionId); }

  async attachExisting(sessionId: string): Promise<void> {
    if (!sessionId) return;
    this.emit(Signal.SESSION_ATTACH_STARTED, { session_id: sessionId });
    // A pane switching to another session stops drawing the one it held now, not when the manifest
    // arrives (sprint 379; S5, v0.21): the records page's open drew the old session's rows under the
    // new one's attach for the length of this fetch.
    if (this.snap.sessionId && this.snap.sessionId !== sessionId) {
      if (this.unsubscribeStream) { this.unsubscribeStream(); this.unsubscribeStream = null; }
      this.patch({ transcript: [], rawEnvelopes: [], envelopeCount: 0, writeCount: 0, resultByCallId: {}, lastUserMessage: null, lastTurnEnd: null, turnToolCount: 0, turnLiveToolName: "" });
    }
    // Look up the manifest so the snapshot's name/driver/workspace
    // fields carry through the same way openSession does.
    const result = await this.client.fetchJson<{
      session_id: string;
      name?: string | null;
      driver?: string | null;
      workspace?: string | null;
      workspace_shape?: string | null;
      bundle?: string | null;
      status?: string | null;
      length?: string | null;
      tone?: string | null;
      handoff?: string | null;
      language?: boolean;
      driver_params?: Record<string, unknown> | null;
      next_turn_index?: number;
    }>(`/api/session/${encodeURIComponent(sessionId)}`);
    if (!result.ok) {
      this.patch({ lastError: `attach: ${result.detail}` });
      return;
    }
    const manifest = result.data;
    this.lastSeq = -1;
    this.seenSeqs.clear();
    this.rowSeqs.clear();
    this.cancelPendingBatch();
    this.waitingEchoes.length = 0;
    this.openCallKey.clear();
    this.activityOutstanding.clear();
    this.harnessToolNames.clear();
    this.thinkingRowSeq.clear();
    this.replyRowSeq.clear();
    this.endedEmittedFor = null;
    this.lastCompactionCut = null;
    this.patch({
      sessionId: manifest.session_id,
      sessionName: manifest.name ?? null,
      driver: manifest.driver ?? this.snap.driver,
      bundleSlug: manifest.bundle ?? null,
      length: manifest.length ?? null,
      tone: manifest.tone ?? null,
      handoff: manifest.handoff ?? null,
      // Sprint 553: the thinking switch read from the manifest's driver_params. A non-bool (unset,
      // or a record from before the key) reads as null, the tri-state's "auto".
      think: typeof manifest.driver_params?.think === "boolean" ? manifest.driver_params.think : null,
      reasoningEffort: typeof manifest.driver_params?.reasoning_effort === "string" ? manifest.driver_params.reasoning_effort : null,
      languageEnabled: manifest.language ?? true,
      workspacePath: manifest.workspace ?? null,
      workspaceShape: manifest.workspace_shape ?? null,
      // Sprint 507: the record's next turn, not 0, so a turn sent before the replay lands is keyed right.
      turnIndex: typeof manifest.next_turn_index === "number" ? manifest.next_turn_index : 0,
      transcript: [],
      rawEnvelopes: [],
      progressByCallId: {},
      envelopeCount: 0,
      writeCount: 0,
      resultByCallId: {},
      lastUserMessage: null,
      lastTurnEnd: null,
      turnToolCount: 0,
      turnLiveToolName: "",
      parkReason: null,
      // UI sprint 101: the server's status at attach. A session that is not running has no
      // turn in flight, so a last turn on the record without a Park ended some other way.
      // Sprint 522: an `interrupted` session is one the app stopped mid-turn (killed, crashed); the
      // turn ended with no reply, and the next message resumes the session.
      turnFailure:
        manifest.status && manifest.status !== SessionStatus.RUNNING
          ? {
              detail: manifest.status === SessionStatus.INTERRUPTED
                ? "the app stopped during this turn; a message continues the session"
                : `the turn ended without parking (session ${manifest.status})`,
              atT: Date.now() / 1000,
            }
          : null,
      language: null,
      languageOff: false,
      languageClearedSeq: -1,
      languageOpenTick: 0,
      endedReason: null,
      runs: [],
      viewOnly: null,
    });
    this.childrenSeen.clear();
    this.delegateCalls.clear();
    this.attachStream(manifest.session_id);
    void this.refreshRuns();
    this.loadTopologyGraph(manifest.session_id).catch(() => undefined);
    this.refreshLanguage();
  }

  async endSession(reason: string = "user_exit"): Promise<void> {
    const sessionId = this.snap.sessionId;
    if (!sessionId) return;
    this.emit(Signal.SESSION_END_REQUESTED, { session_id: sessionId, reason });
    const result = await this.client.fetchJson<unknown>(
      `/api/session/${encodeURIComponent(sessionId)}/end`,
      // The server reads `source` (server.py, the /end route) onto the record's SessionEndRequested;
      // sprint 337 (plan row F2, F330). Before, the body said `reason`, so every end recorded "user_end".
      { method: "POST", body: { source: reason } },
    );
    if (!result.ok) {
      this.patch({ lastError: `session_end: ${result.detail}` });
      this.forceClose(reason);
      return;
    }
    // The controller owns the session's lifecycle: endSession must not
    // return until the close-emits have fired. The SessionEnded envelope's
    // handler patches endedReason and emits SESSION_ENDED_LOCAL; forceClose
    // below closes the stream and unbinds, whether or not the envelope came.
    // Poll the snapshot's endedReason for up to 2s, then forceClose.
    // STREAM_CLOSED fires once: closeStreamOnEnd emits it only from the call
    // that actually closed an open stream. SESSION_ENDED_LOCAL only fires from
    // the envelope path, so callers of endSession see it only if the server
    // acknowledged with an envelope in time.
    const deadline = Date.now() + 2000;
    while (Date.now() < deadline) {
      if (this.snap.endedReason != null) break;
      await new Promise((r) => setTimeout(r, 25));
    }
    // An explicit end unbinds; a session reached by attach stays resumable.
    this.forceClose(reason);
  }

  pickDriver(name: string): void {
    // Sprint 085 followup + 2026-09-25 fix: the picker-freeze rule
    // Peter asked for gates the UI dropdown (toggleDd), not this
    // method. The /model slash command calls pickDriver mid-session
    // and must always patch the driver and emit DRIVER_PICKED.
    // Sweep any AuthPromptCard rows only before a session is bound —
    // mid-session switches don't get an auth-card race because the
    // card can't fire (guarded below).
    if (!this.snap.sessionId) {
      const swept = this.snap.transcript.filter((row) => row.kind !== "AuthPrompt");
      this.patch({ driver: name, transcript: swept });
    } else {
      this.patch({ driver: name });
    }
    this.emit(Signal.DRIVER_PICKED, { driver: name });
    // Auth card only fires pre-session for CLIs whose login flow fits
    // the AuthPromptCard shape.
    if (!this.snap.sessionId && this.cliLoginSupported.includes(name)) {
      this.maybeOpenAuthPrompt(name);
    }
  }

  private async maybeOpenAuthPrompt(cli: string): Promise<void> {
    try {
      const res = await this.client.fetchJson<{ authed: boolean | null }>(
        `/api/cli/${encodeURIComponent(cli)}/status`,
      );
      // CLI_STATUS_CHECKED (sprint 370): authed is null when the probe gave no answer.
      this.emit(Signal.CLI_STATUS_CHECKED, { driver: cli, authed: res.ok ? res.data.authed : null });
      if (!res.ok) return;
      if (res.data.authed === false) this.openAuthPrompt(cli);
    } catch {
      // status probe unreachable — no card
      this.emit(Signal.CLI_STATUS_CHECKED, { driver: cli, authed: null });
    }
  }

  openAuthPrompt(cli: string): void {
    // AuthPrompt transcript row. Row.tsx dispatches on kind="AuthPrompt"
    // to render AuthPromptCard, which owns the pty lifecycle
    // (POST /api/cli/<cli>/pty/start, GET stream, POST stdin, POST close).
    // Negative seq keeps the row above any envelope-derived rows.
    this.appendTranscript({
      seq: -Math.round(Date.now()) - 7,
      kind: "AuthPrompt",
      role: "system",
      text: cli,
    });
    if (this.paneId !== null) this.emit(Signal.CLI_LOGIN_PROMPTED, { pane_id: this.paneId, driver: cli });
  }

  /** Choose the bundle openSession will pass unless overridden. Null
   * clears the choice. Silent no-op after a session opens; the bundle
   * is fixed on the record at that point. */
  /** UI sprint 143 (kernel K296): the Length and Tone positions for the session the bar opens.
   * Silent no-op after a session opens: a change then is a PATCH, recorded as SessionChanged. */
  pickControls(length: string | null, tone: string | null): void {
    if (this.snap.sessionId) return;
    // The pick travels in POST /api/session and lands on the manifest and, as SessionStarted.length/
    // tone and the `control` fragments, on the record; CONTROLS_PICKED writes it when made (sprint 369).
    this.patch({ length, tone });
    if (this.paneId !== null) this.emit(Signal.CONTROLS_PICKED, { pane_id: this.paneId, length, tone });
  }

  pickBundle(slug: string | null): void {
    if (this.snap.sessionId) return;
    this.patch({ bundleSlug: slug });
    this.emit(Signal.BUNDLE_PICKED, { bundle: slug });
  }

  /** Sprint 086 followup — thread the picker's chosen workspace into
   *  the controller so the next openSession sends it as the workspace
   *  field. Empty string clears (falls back to substrate's per-session
   *  sandbox default). Silent no-op once a session is bound. */
  pickWorkspace(path: string | null): void {
    if (this.snap.sessionId) return;
    this.patch({ workspacePath: (path ?? "") || null });
  }

  /** Post an authored topology spec to /api/validate. Returns
   * {valid, error?} the server produced. Emits the SPEC_VALIDATE
   * pair so parity harnesses can see the round trip. */
  async validateSpec(spec: Record<string, unknown>): Promise<{ valid: boolean; error?: string }> {
    const name = typeof spec.name === "string" ? spec.name : "";
    this.emit(Signal.SPEC_VALIDATE_REQUESTED, name ? { topology_name: name } : {});
    const result = await this.client.fetchJson<{ valid: boolean; error?: string }>("/api/validate", { method: "POST", body: spec });
    if (!result.ok) {
      const err = `validate: ${result.detail}`;
      this.emit(Signal.SPEC_VALIDATED, { valid: false, error: err });
      return { valid: false, error: err };
    }
    const r = result.data;
    if (r.valid) this.emit(Signal.SPEC_VALIDATED, { valid: true });
    else this.emit(Signal.SPEC_VALIDATED, { valid: false, error: String(r.error ?? "") });
    return { valid: !!r.valid, error: r.error };
  }

  /** Post an authored topology spec to /api/build. Validates first
   * so a bad spec never reaches the runtime. Returns whatever the
   * server produced on success or an error string. Emits the SPEC_BUILD
   * pair or SPEC_BUILD_REJECTED. */
  async buildSpec(spec: Record<string, unknown>): Promise<{ ok: boolean; run?: Record<string, unknown>; error?: string }> {
    const name = typeof spec.name === "string" ? spec.name : "";
    this.emit(Signal.SPEC_BUILD_REQUESTED, name ? { topology_name: name } : {});
    const v = await this.client.fetchJson<{ valid: boolean; error?: string }>("/api/validate", { method: "POST", body: spec });
    if (!v.ok || !v.data.valid) {
      const err = !v.ok ? `validate: ${v.detail}` : String(v.data.error ?? "invalid spec");
      this.emit(Signal.SPEC_BUILD_REJECTED, { reason: err });
      return { ok: false, error: err };
    }
    const r = await this.client.fetchJson<Record<string, unknown>>("/api/build", { method: "POST", body: spec });
    if (!r.ok) {
      const err = `build: ${r.detail}`;
      this.emit(Signal.SPEC_BUILD_REJECTED, { reason: err });
      return { ok: false, error: err };
    }
    const run = r.data;
    const unfired = Array.isArray(run.unfired_triggers) ? run.unfired_triggers : [];
    this.emit(Signal.SPEC_BUILT, {
      run_name: String(run.name ?? ""),
      status: String(run.status ?? "unknown"),
      ...(unfired.length ? { unfired_triggers_count: unfired.length } : {}),
    });
    return { ok: true, run };
  }

  /** Route a prompt line. `/foo` goes to a slash handler, plain text
   * to `sendTurn`. Returns true when the line was consumed as a
   * slash so the caller can hand a residual back if it wants. */
  /** `onRefused` (sprint 451) runs when the server refuses the message's turn, so the input bar can put the draft back. */
  async submitLine(line: string, attachments: { kind: string; label: string; ref: string; span?: number[]; text?: string }[] = [], onRefused?: () => void): Promise<boolean> {
    const text = line.trim();
    if (!text) return true;
    if (!text.startsWith("/")) {
      await this.sendTurn(text, { attachments, onRefused });
      return false;
    }
    // UI sprint 123: `//<command>` passes `/<command>` to the driver itself (e.g. Claude's /context).
    if (text.startsWith("//")) {
      await this.sendTurn(text.slice(1), { driverCommand: true, onRefused });
      return true;
    }
    const parts = text.slice(1).split(/\s+/);
    const cmd = parts[0].toLowerCase();
    const rest = parts.slice(1).join(" ");
    this.emit(Signal.SLASH_ROUTED, { cmd });
    const command = this.slashCommands().find((c) => c.names.includes(cmd));
    if (command) {
      await command.run(rest);
      return true;
    }
    this.appendTranscript({
      seq: -Math.round(Date.now()) - 4,
      kind: "SlashUnknown", role: "warning",
      text: `unknown slash: /${cmd}. /help for the list.`,
    });
    this.emit(Signal.SLASH_UNKNOWN, { cmd });
    return true;
  }

  /** The slash commands: what the menu lists, what `/help` prints and what `submitLine` runs. UI
   * sprint 107 made the dispatch and `/help` one table; UI sprint 162 made the menu read it too
   * (`slashCatalog`), with a description per command and, for a fixed set, its choices. */
  private slashCommands(): SlashCommand[] {
    const control = (
      field: "guidance" | "length" | "tone" | "handoff", about: string, choices: readonly string[], current: () => string,
    ): SlashCommand => ({
      names: [field], usage: `/${field} <${choices.join("|")}>`, about, choices, current,
      run: (rest: string) => rest
        ? this.setControl(field, rest.trim())
        : this.controlRow(`${field}: ${current()}. use /${field} <${choices.join("|")}>.`, false),
    });
    const thinkEntry = this.snap.driver ? this.snap.reasoningLevels[this.snap.driver] : undefined;
    const thinkLevels = thinkEntry?.levels ?? [];
    const thinkOffered = [...(thinkEntry?.can_disable ? ["off"] : []), "auto", ...thinkLevels];
    const thinkUsage = `/think <${thinkOffered.join("|")}>`;
    return [
      { names: ["exit", "quit", "end"], usage: "/exit", about: "end this session", run: () => this.endSession("user_end") },
      {
        names: ["model", "driver"], usage: "/model <name>", about: "switch the model this session runs on",
        run: (rest) => {
          if (rest) this.pickDriver(rest);
          else this.appendTranscript({
            seq: -Math.round(Date.now()) - 2,
            kind: "SlashHelp", role: "system",
            text: this.snap.driver ? `current driver: ${this.snap.driver}. use /model <name> to switch.` : "no model picked yet. use /model <name> to pick one.",
          });
        },
      },
      {
        names: ["name", "rename"], usage: "/name <new>", about: "rename this session",
        run: async (rest) => {
          if (rest) { await this.renameSession(rest); return; }
          this.appendTranscript({
            seq: -Math.round(Date.now()) - 9,
            kind: "SlashHelp", role: "system",
            text: `current name: ${this.snap.sessionName ?? "(unnamed)"}. use /name <new> to rename.`,
          });
        },
      },
      // UI sprint 161: guidance, length and tone, mid-session. No argument names the current value.
      control("guidance", "how much of the working standard the model gets", ["auto", ...Object.keys(GUIDANCE_LEVEL_BUNDLES)], () => this.guidanceLevel() ?? "auto"),
      control("length", "how long replies run", Object.values(LengthPosition), () => this.snap.length ?? LENGTH_DEFAULT),
      control("tone", "the register of replies", Object.values(TonePosition), () => this.snap.tone ?? TONE_DEFAULT),
      // UI sprint 184 (kernel K334): how readily the model hands work to delegate, review or build.
      control("handoff", "how readily the model hands work to delegate, review or build", Object.values(HandoffPosition), () => this.snap.handoff ?? HANDOFF_DEFAULT),
      {
        // Sprint 553: the model's thinking switch (research r2 §4). Tri-state: unset is "auto" (the
        // per-model probe decides). The setter merges over the manifest's whole driver_params.
        names: ["think"], usage: thinkUsage,
        about: "the model's thinking output: on, off, auto (the per-model probe decides), or a reasoning level",
        choices: thinkOffered,
        current: () => (this.snap.reasoningEffort !== null ? this.snap.reasoningEffort : this.snap.think === null ? "auto" : this.snap.think ? "on" : "off"),
        run: (rest: string) => {
          const arg = rest.trim();
          if (!arg) {
            if (thinkOffered.length === 1) { this.controlRow("think: this model has no thinking control.", false); return; }
            const state = this.snap.reasoningEffort !== null ? this.snap.reasoningEffort : this.snap.think === null ? "auto" : this.snap.think ? "on" : "off";
            this.controlRow(`think: ${state}. use ${thinkUsage}.`, false);
            return;
          }
          if (!thinkOffered.includes(arg)) {
            this.controlRow(`think: unknown option ${JSON.stringify(arg)}. use ${thinkUsage}.`, true);
            return;
          }
          if (arg === "on" || arg === "off" || arg === "auto") return this.setThink(arg);
          return this.setReasoningEffort(arg);
        },
      },
      {
        // UI sprint 122: load the dellm skill for this session and send the text after it as the
        // turn (kernel K277). The skill stays loaded for the rest of the session.
        names: ["dellm"], usage: "/dellm <text>", about: "load the plain-prose editing skill and send the text",
        run: (rest) => this.sendTurn(rest || "Apply the dellm skill to your next reply.", { skill: "dellm" }),
      },
      {
        names: ["list", "ls"], usage: "/list", about: "list the sessions on the server",
        run: async () => {
          await this.loadLiveSessions();
          const rows = this.snap.liveSessions;
          const text = rows.length
            ? `${rows.length} session${rows.length === 1 ? "" : "s"}: ${rows.map(r => `${r.name} (${r.status})`).join(", ")}`
            : "no sessions on the server";
          this.appendTranscript({
            seq: -Math.round(Date.now()) - 10,
            kind: "SlashListed", role: "system",
            text,
          });
        },
      },
      { names: ["interrupt", "int"], usage: "/interrupt", about: "stop the turn in flight (also ^C)", run: () => this.interruptTurn() },
      {
        // UI sprint 172: the language lens and the bar line's shifts.
        names: ["language"], usage: "/language [open|clear|off|on]",
        about: "open the language lens; clear, hide or show the shifts on the bar line",
        choices: ["open", "clear", "off", "on"], current: () => (this.snap.languageOff ? "off" : "on"),
        run: (rest) => {
          const arg = rest.trim();
          if (arg === "clear") this.patch({ languageClearedSeq: this.snap.language?.last_seq ?? -1 });
          else if (arg === "off") this.patch({ languageOff: true });
          else if (arg === "on") this.patch({ languageOff: false });
          else if (arg === "" || arg === "open") {
            this.refreshLanguage();
            this.patch({ languageOpenTick: this.snap.languageOpenTick + 1 });
          }
          else this.controlRow(`language: unknown option ${JSON.stringify(arg)}. use /language [open|clear|off|on].`, false);
        },
      },
      {
        // UI sprint 182: the runs this session started (kernel K330). No id picks the latest.
        names: ["run", "runs"], usage: "/run [stop|focus] [run id]",
        about: "list this session's runs; stop one, or show its pane",
        choices: ["stop", "focus"],
        run: async (rest) => {
          await this.refreshRuns();
          const [action, id] = rest.trim().split(/\s+/);
          const runs = this.snap.runs;
          if (!action) {
            this.controlRow(runs.length
              ? runs.map((r) => `${r.run_id} · ${r.topology} · ${r.running ? "running" : `ended ${r.outcome ?? ""}`}`).join("\n")
              : "this session has started no runs", false);
            return;
          }
          const pool = action === "stop" ? runs.filter((r) => r.running) : runs;
          const run = id ? runs.find((r) => r.run_id === id) : pool[pool.length - 1];
          if (!run) { this.controlRow(id ? `no run ${id} in this session` : "no run to " + action, true); return; }
          if (action === "stop") await this.stopRun(run.run_id);
          else if (action === "focus") this.emit(Signal.RUN_FOCUS_REQUESTED, { run_id: run.run_id, topology: run.topology, sessions: run.sessions });
          else this.controlRow(`run: unknown action ${JSON.stringify(action)}. use /run [stop|focus] [run id].`, true);
        },
      },
      // UI sprint 140: fold or unfold every tool card, as ⌘E does. /fold flips; /unfold unfolds.
      { names: ["fold"], usage: "/fold", about: "fold or unfold all tool output (also ⌘E)", run: () => { toggleToolOutputMode(ToolOutputModeSetCause.SLASH); } },
      { names: ["unfold"], usage: "/unfold", about: "unfold all tool output", run: () => { setToolOutputMode("expanded", ToolOutputModeSetCause.SLASH); } },
      { names: ["clear"], usage: "/clear", about: "clear the transcript view", run: () => { this.patch({ transcript: [] }); } },
      {
        names: ["help", "?"], usage: "/help", about: "list these commands",
        run: () => {
          this.appendTranscript({
            seq: -Math.round(Date.now()) - 3,
            kind: "SlashHelp", role: "system",
            text: "slash commands",
            helpRows: this.slashCommands().map((c) => ({ usage: c.usage, about: c.about })),
          });
        },
      },
    ];
  }

  /** The slash commands as the menu shows them (UI sprint 162): each command's name, usage and
   * description, and for a fixed set its choices and the session's current value. */
  slashCatalog(): SlashCatalogEntry[] {
    return this.slashCommands().map((c) => ({
      name: c.names[0], aliases: c.names.slice(1), usage: c.usage, about: c.about,
      choices: c.choices ? [...c.choices] : null,
      current: c.current ? c.current() : null,
    }));
  }

  /** Rename the current session. PATCH /api/session/<id> body
   * `{name: <new>}`. Refreshes the snapshot's sessionName on ACK. */
  /** UI sprint 145: name this pane's session from the top bar. With a session open this is
   * renameSession (PATCH); before it opens, the name is held and sent when it opens. */
  async nameSession(newName: string): Promise<void> {
    const name = newName.trim();
    if (!name) return;
    if (this.snap.sessionId) { await this.renameSession(name); return; }
    this.patch({ sessionName: name });
  }

  /** UI sprint 161 (kernel K296, K298; vocabulary § U): change guidance, length or tone. Before a
   * session opens it is the pick the open carries; after, a PATCH the next turn records as
   * SessionChanged and draws in the history. The snapshot follows the server's reply. */
  async setControl(field: "guidance" | "length" | "tone" | "handoff", value: string): Promise<void> {
    const sessionId = this.snap.sessionId;
    if (!sessionId) {
      if (field === "guidance") {
        const bundle = value === "auto" ? null : (GUIDANCE_LEVEL_BUNDLES as Record<string, string>)[value];
        if (bundle === undefined) { this.controlRow(`unknown guidance level ${value}`, true); return; }
        this.patch({ bundleSlug: bundle });
      } else {
        this.patch({ [field]: value } as Partial<Snapshot>);
      }
      this.controlRow(`${field} ${value} for the session this pane opens`, false);
      return;
    }
    const result = await this.client.fetchJson<{ bundle?: string | null; length?: string | null; tone?: string | null; handoff?: string | null }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
      { method: "PATCH", body: { [field]: value } },
    );
    if (!result.ok) { this.controlRow(`${field} not changed: ${result.detail}`, true); return; }
    this.patch({
      bundleSlug: result.data.bundle ?? null,
      length: result.data.length ?? null,
      tone: result.data.tone ?? null,
      handoff: result.data.handoff ?? null,
    });
    this.controlRow(`${field} set to ${value}; it applies from the next message`, false);
  }

  /** Sprint 552 — the language kill switch. PATCH /api/session/<id> {language}. The server's
   *  flag stops the per-turn LanguageProfile write and makes /language answer empty; the next
   *  turn's topology reads it. */
  async setLanguage(on: boolean): Promise<void> {
    const sessionId = this.snap.sessionId;
    if (!sessionId) return;
    const result = await this.client.fetchJson<{ language?: boolean }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
      { method: "PATCH", body: { language: on } },
    );
    if (!result.ok) { this.controlRow(`language not changed: ${result.detail}`, true); return; }
    this.patch({ languageEnabled: result.data.language ?? on });
    this.controlRow(`language ${on ? "on" : "off"}; it applies from the next turn`, false);
  }

  /** Sprint 553 — the model's thinking switch (research r2 §4). PATCH /api/session/<id> replaces
   *  the whole `driver_params` dict, so this reads the session's current params first and changes
   *  the one key: a picked `driver_version` or `num_ctx` survives. `auto` deletes `think`, which
   *  hands the decision back to the per-model probe. Before a session opens it is the pick the
   *  open carries (`openSession` folds `snap.think` into `params`). */
  async setThink(value: "on" | "off" | "auto"): Promise<void> {
    const sessionId = this.snap.sessionId;
    if (!sessionId) {
      this.patch({ think: value === "auto" ? null : value === "on", reasoningEffort: null });
      this.controlRow(`think ${value} for the session this pane opens`, false);
      return;
    }
    const current = await this.client.fetchJson<{ driver_params?: Record<string, unknown> | null }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
    );
    if (!current.ok) { this.controlRow(`think not changed: ${current.detail}`, true); return; }
    const params: Record<string, unknown> = { ...(current.data.driver_params ?? {}) };
    delete params.reasoning_effort;
    if (value === "auto") delete params.think;
    else params.think = value === "on";
    const result = await this.client.fetchJson<{ driver_params?: Record<string, unknown> | null }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
      { method: "PATCH", body: { driver_params: Object.keys(params).length ? params : null } },
    );
    if (!result.ok) { this.controlRow(`think not changed: ${result.detail}`, true); return; }
    const saved = result.data.driver_params?.think;
    this.patch({ think: typeof saved === "boolean" ? saved : null, reasoningEffort: null });
    this.controlRow(`think ${value}; it applies from the next message`, false);
  }

  async setReasoningEffort(level: string): Promise<void> {
    const sessionId = this.snap.sessionId;
    if (!sessionId) {
      this.patch({ reasoningEffort: level, think: null });
      this.controlRow(`think ${level} for the session this pane opens`, false);
      return;
    }
    const current = await this.client.fetchJson<{ driver_params?: Record<string, unknown> | null }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
    );
    if (!current.ok) { this.controlRow(`think not changed: ${current.detail}`, true); return; }
    const params: Record<string, unknown> = { ...(current.data.driver_params ?? {}) };
    delete params.think;
    params.reasoning_effort = level;
    const result = await this.client.fetchJson<{ driver_params?: Record<string, unknown> | null }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
      { method: "PATCH", body: { driver_params: Object.keys(params).length ? params : null } },
    );
    if (!result.ok) { this.controlRow(`think not changed: ${result.detail}`, true); return; }
    const saved = result.data.driver_params?.reasoning_effort;
    this.patch({ reasoningEffort: typeof saved === "string" ? saved : null, think: null });
    this.controlRow(`think ${level}; it applies from the next message`, false);
  }

  private controlRow(text: string, refused: boolean): void {
    this.appendTranscript({
      seq: -Math.round(Date.now()) - 11,
      kind: refused ? "ControlRefused" : "ControlSet", role: refused ? "warning" : "system",
      text,
    });
  }

  /** The session's guidance level, read from its bundle (§ U); null when the bundle is no level's. */
  guidanceLevel(): string | null {
    const bundle = this.snap.bundleSlug;
    const hit = Object.entries(GUIDANCE_LEVEL_BUNDLES).find(([, b]) => b === bundle);
    return hit ? hit[0] : null;
  }

  async renameSession(newName: string): Promise<void> {
    const sessionId = this.snap.sessionId;
    if (!sessionId) return;
    const result = await this.client.fetchJson<{ name?: string | null }>(
      `/api/session/${encodeURIComponent(sessionId)}`,
      { method: "PATCH", body: { name: newName } },
    );
    if (this.paneId !== null) this.emit(Signal.SESSION_RENAMED, { pane_id: this.paneId, session_id: sessionId, outcome: result.ok ? SessionRenamedOutcome.RENAMED : SessionRenamedOutcome.REFUSED });
    if (!result.ok) {
      this.appendTranscript({
        seq: -Math.round(Date.now()) - 7,
        kind: "RenameFailed", role: "warning",
        text: `rename failed: ${result.detail}`,
      });
      return;
    }
    this.patch({ sessionName: result.data.name ?? newName });
    this.appendTranscript({
      seq: -Math.round(Date.now()) - 8,
      kind: "Renamed", role: "system",
      text: `session renamed to ${result.data.name ?? newName}`,
    });
  }

  /** Interrupt the in-flight turn. Server refuses if no turn is
   * running (returns {interrupted: false}). Records the outcome as a
   * transcript row so the UI shows what happened. */
  async interruptTurn(tier: TurnInterruptedTier = TurnInterruptedTier.HARD, recordRoot?: string): Promise<void> {
    const sessionId = this.snap.sessionId;
    if (!sessionId) return;
    // Phase 8 item 9 descent scope: when `recordRoot` is set, the client
    // is descended into a delegate; the server routes the interrupt to
    // the CHILD runtime's producers, not the session's.
    const params = new URLSearchParams({ tier });
    if (recordRoot) params.set("record_root", recordRoot);
    const result = await this.client.fetchJson<{
      interrupted?: boolean;
      landed?: boolean;
      signal?: boolean;
      pending?: boolean;
      tier?: string;
      scope?: "session" | "descent";
      record_root?: string;
    }>(
      `/api/session/${encodeURIComponent(sessionId)}/interrupt?${params.toString()}`,
      { method: "POST", body: {} },
    );
    if (!result.ok) {
      this.appendTranscript({
        seq: -Math.round(Date.now()) - 5,
        kind: "InterruptFailed", role: "warning",
        text: `interrupt failed: ${result.detail}`,
      });
      return;
    }
    const wasInterrupted = result.data?.interrupted === true;
    const landed = result.data?.landed === true;
    const isSignal = result.data?.signal === true;
    // Kernel K355: the turn was still loading its record; the cancel runs as it finishes.
    const isPending = result.data?.pending === true;
    const scope = result.data?.scope === "descent" ? "descent" : "session";
    const scopeSuffix = scope === "descent" ? " · scoped to child" : "";
    let text: string;
    if (isSignal) {
      text = `^C — soft interrupt requested; the model will stop after this tool${scopeSuffix}`;
    } else if (isPending && !landed) {
      text = "^C — interrupt taken; the turn stops when it finishes loading";
    } else if (wasInterrupted && tier === TurnInterruptedTier.HARD) {
      text = scope === "descent"
        ? "^C — hard interrupt; tool cancelled · cancel_producer on the child's runtime"
        : "^C — hard interrupt; producer cancelled";
    } else if (wasInterrupted) {
      text = `^C interrupt (${landed ? "landed" : "dispatched — envelope arriving on /events"})${scopeSuffix}`;
    } else {
      text = scope === "descent"
        ? "^C — no turn in flight on the child (already parked or ended)"
        : "^C — no turn in flight";
    }
    this.appendTranscript({ seq: -Math.round(Date.now()) - 6, kind: "Interrupted", role: "system", text });
    this.emit(Signal.TURN_INTERRUPTED, { was_interrupted: wasInterrupted, landed, tier, signal: isSignal, scope });
  }

  disconnect(): void {
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    if (this.unsubscribeStream) { this.unsubscribeStream(); this.unsubscribeStream = null; }
    this.cancelPendingBatch();
    this.listeners.clear();
  }

  private cancelPendingBatch(): void {
    this.clearQueue();
    if (this.batchRafId !== null) { cancelAnimationFrame(this.batchRafId); this.batchRafId = null; }
  }

  // ── internal ────────────────────────────────────────────────────────
  private attachStream(sessionId: string): void {
    if (this.unsubscribeStream) { this.unsubscribeStream(); this.unsubscribeStream = null; }
    this.patch({ connection: PaneDrawnConnection.CONNECTING });
    // Sprint 533: `this.lastSeq` is the resume cursor the controller's own reconnect carries. A
    // reconnect through `handleStreamError` builds a fresh EventSource, which cannot set an initial
    // Last-Event-ID; `streamRecord` passes `this.lastSeq` as the `since_seq` query parameter, which
    // the server honours the same way as a Last-Event-ID header, so the reconnect resumes past the
    // last seq it drew rather than replaying the record and leaning on `seenSeqs`.
    this.unsubscribeStream = this.client.streamRecord(sessionId, this.lastSeq, {
      onOpen: () => { this.patch({ connection: PaneDrawnConnection.CONNECTED }); this.emit(Signal.STREAM_ATTACHED, { session_id: sessionId }); },
      onEnvelope: (env) => this.handleEnvelope(sessionId, env),
      onClose: () => this.handleStreamClose(sessionId),
      onError: () => this.handleStreamError(sessionId),
    });
  }

  private handleStreamClose(sessionId: string): void {
    // Graceful close on RunFinalised; the SessionEnded envelope already
    // updated state. Move connection to closed and stop.
    if (this.snap.sessionId !== sessionId) return;
    this.patch({ connection: PaneDrawnConnection.CLOSED });
    this.emit(Signal.STREAM_CLOSED, { session_id: sessionId });
  }

  private handleStreamError(sessionId: string): void {
    if (this.snap.sessionId !== sessionId) return;
    this.patch({ connection: PaneDrawnConnection.RECONNECTING });
    this.emit(Signal.STREAM_RECONNECTING, { session_id: sessionId });
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.snap.sessionId === sessionId) this.attachStream(sessionId);
    }, 1000);
  }

  private handleEnvelope(sessionId: string, env: RecordEnvelope): void {
    // Sprint 524: queue the envelope and schedule a batch drain on the next animation frame.
    // Duplicate-seq detection stays synchronous so a reconnect's replay never queues.
    if (typeof env.seq === "number" && this.seenSeqs.has(env.seq)) {
      // A replayed envelope is its own one-row batch skip (sprint 532): it is rejected before the queue,
      // so it is not part of any frame's fold.
      if (this.paneId !== null) this.emit(Signal.TRANSCRIPT_ROWS_SKIPPED, { count: 1, reasons: { [TranscriptRowSkippedReason.DUPLICATE_SEQ]: 1 }, last_seq: env.seq });
      return;
    }
    this.envelopeQueue.push({ sessionId, env });
    if (typeof requestAnimationFrame === "function") {
      if (this.batchRafId === null) {
        this.batchRafId = requestAnimationFrame(() => { this.batchRafId = null; void this.drainBatch(); });
      }
    } else {
      // No requestAnimationFrame (node tests): each envelope is its own batch.
      this.beginBatch();
      this.processEnvelope(sessionId, env);
      this.clearQueue();
      this.emitBatchSummaries();
      this.notifyListeners();
    }
  }

  /** Sprint 532: reset the per-batch signal accumulators at the start of a frame's fold. */
  private beginBatch(): void {
    this.batchAppendCount = 0;
    this.batchFirstSeq = -1;
    this.batchLastSeq = -1;
    this.batchSkipCount = 0;
    this.batchSkipReasons = {};
    this.batchSkipLastSeq = -1;
  }

  /** Sprint 532: emit the frame's batch summaries — one STREAM_BATCH_FOLDED for the envelopes folded,
   *  one TRANSCRIPT_ROWS_SKIPPED for the rows skipped — in place of the per-envelope tags. STREAM_BATCH_FOLDED
   *  comes first (it raises T4's appended high-water); TRANSCRIPT_ROWS_SKIPPED's last_seq advances T4's
   *  answered high-water for the skipped rows (electron/invariants.ts). */
  private emitBatchSummaries(): void {
    if (this.batchAppendCount > 0) {
      this.emit(Signal.STREAM_BATCH_FOLDED, { count: this.batchAppendCount, first_seq: this.batchFirstSeq, last_seq: this.batchLastSeq });
    }
    if (this.batchSkipCount > 0 && this.paneId !== null) {
      this.emit(Signal.TRANSCRIPT_ROWS_SKIPPED, { count: this.batchSkipCount, reasons: this.batchSkipReasons, last_seq: this.batchSkipLastSeq });
    }
  }

  /** Sprint 723: the oldest queued envelope. The slot is released at once; once the taken slots are at least half
   *  the array (and at least QUEUE_COMPACT_MIN), the live tail moves to the front in one `splice`, which copies at
   *  most as many elements as the takes since the last compaction: constant per take, amortized. */
  private takeEnvelope(): { sessionId: string; env: RecordEnvelope } {
    const item = this.envelopeQueue[this.queueHead]!;
    this.envelopeQueue[this.queueHead] = undefined;
    this.queueHead += 1;
    if (this.queueHead === this.envelopeQueue.length) this.clearQueue();
    else if (this.queueHead >= QUEUE_COMPACT_MIN && this.queueHead * 2 >= this.envelopeQueue.length) {
      this.envelopeQueue.splice(0, this.queueHead);
      this.queueHead = 0;
    }
    return item;
  }

  private clearQueue(): void {
    this.envelopeQueue.length = 0;
    this.queueHead = 0;
  }

  /** Drain the envelope queue in one pass, then fire listeners once.
   *  For large backlogs (opening a long session), yields after BATCH_FRAME_BUDGET_MS
   *  and resumes in the next frame. During the drain, rawEnvelopes, transcript, progressByCallId and
   *  resultByCallId are mutated in place; flushBatch raises the versions of those that changed. */
  drainBatch(): void | Promise<void> {
    this.draining = true;
    this.batchChunks = new Map();
    this.beginBatch();
    const start = performance.now();
    while (this.queueHead < this.envelopeQueue.length) {
      if (performance.now() - start > BATCH_FRAME_BUDGET_MS) {
        this.draining = false;
        this.flushBatch();
        this.notifyListeners();
        this.batchRafId = requestAnimationFrame(() => { this.batchRafId = null; void this.drainBatch(); });
        return;
      }
      const { sessionId, env } = this.takeEnvelope();
      this.processEnvelope(sessionId, env);
    }
    this.draining = false;
    this.flushBatch();
    this.notifyListeners();
  }

  /** Join chunk buffers and raise the version of each collection the batch changed. Sprint 723: the arrays and
   *  maps are not copied (a copy per frame made a frame's cost grow with the record: 193,605 envelopes took
   *  4 whole-record copies a frame). The snapshot object is new, so a reader of the object redraws; a reader that
   *  memoizes on a collection compares its version. */
  private flushBatch(): void {
    if (this.batchChunks) {
      for (const [key, chunks] of this.batchChunks) {
        const entry = this.snap.progressByCallId[key];
        if (entry) {
          const trimmed = trimStreamText(chunks.join(""));
          entry.text = trimmed.text;
          entry.droppedLines += trimmed.droppedLines;
          this.dirtyProgress = true;
        }
      }
      this.batchChunks = null;
    }
    const s = this.snap;
    this.snap = {
      ...s,
      envelopesVersion: this.dirtyEnvelopes ? s.envelopesVersion + 1 : s.envelopesVersion,
      transcriptVersion: this.dirtyTranscript ? s.transcriptVersion + 1 : s.transcriptVersion,
      progressVersion: this.dirtyProgress ? s.progressVersion + 1 : s.progressVersion,
      resultsVersion: this.dirtyResults ? s.resultsVersion + 1 : s.resultsVersion,
    };
    this.dirtyEnvelopes = false;
    this.dirtyTranscript = false;
    this.dirtyProgress = false;
    this.dirtyResults = false;
    // Sprint 532: one STREAM_BATCH_FOLDED / TRANSCRIPT_ROWS_SKIPPED per frame, after the snapshot is
    // fresh. A mid-drain yield flushes a partial batch; the next frame's drainBatch calls beginBatch.
    this.emitBatchSummaries();
  }

  /** Sprint 524: process one envelope into the snapshot — the work handleEnvelope did before batching. */
  private processEnvelope(sessionId: string, env: RecordEnvelope): void {
    if (typeof env.seq === "number") this.seenSeqs.add(env.seq);
    if (typeof env.seq === "number" && env.seq > this.lastSeq) this.lastSeq = env.seq;
    // Sprint 532: accumulate into the frame's batch instead of emitting STREAM_ENVELOPE_APPENDED per
    // envelope; emitBatchSummaries fires one STREAM_BATCH_FOLDED at flush.
    this.batchAppendCount += 1;
    if (typeof env.seq === "number") {
      if (this.batchFirstSeq < 0) this.batchFirstSeq = env.seq;
      this.batchLastSeq = env.seq;
    }
    const pending = this.ackPending;
    if (pending && pending.sessionId === sessionId && env.kind === EnvelopeKind.UserMessage && env.payload?.turn_index === pending.turnIndex) {
      this.ackPending = null;
      this.emit(Signal.TURN_ACK, { session_id: sessionId });
    }
    const recorded = env.kind === EnvelopeKind.UserMessage ? env.payload?.turn_index : undefined;
    if (typeof recorded === "number" && recorded + 1 > this.snap.turnIndex) this.patch({ turnIndex: recorded + 1 });
    const isWrite = env.kind === EnvelopeKind.ToolResult || env.kind === EnvelopeKind.FileWritten;
    const isCall = env.kind === EnvelopeKind.ToolCall || env.kind === EnvelopeKind.HarnessToolCall;
    const isResult = env.kind === EnvelopeKind.ToolResult || env.kind === EnvelopeKind.HarnessToolResult;
    const isTurnEnd = env.kind === EnvelopeKind.Returned || env.kind === EnvelopeKind.Park || env.kind === EnvelopeKind.SessionEnded;
    if (this.draining) {
      this.snap.rawEnvelopes.push(env);
      this.dirtyEnvelopes = true;
      this.snap.envelopeCount++;
      if (isWrite) this.snap.writeCount++;
      if (env.kind === EnvelopeKind.UserMessage) {
        this.snap.lastUserMessage = env;
        this.snap.turnToolCount = 0;
        this.snap.turnLiveToolName = "";
        this.activityOutstanding.clear();
      }
      if (isTurnEnd) this.snap.lastTurnEnd = env;
      if (isCall) {
        this.snap.turnToolCount++;
        const callId = typeof env.payload?.call_id === "string" ? env.payload.call_id : "";
        const toolName = typeof env.payload?.tool === "string" ? env.payload.tool : "tool";
        if (callId) this.activityOutstanding.set(callId, toolName);
        this.snap.turnLiveToolName = toolName;
      }
      if (isResult) {
        const callId = typeof env.payload?.call_id === "string" ? env.payload.call_id : "";
        if (callId) this.activityOutstanding.delete(callId);
        const last = this.activityOutstanding.size ? Array.from(this.activityOutstanding.values()).pop()! : "";
        this.snap.turnLiveToolName = last;
      }
    } else {
      const activityPatch: Partial<Snapshot> = {};
      if (env.kind === EnvelopeKind.UserMessage) {
        activityPatch.lastUserMessage = env;
        activityPatch.turnToolCount = 0;
        activityPatch.turnLiveToolName = "";
        this.activityOutstanding.clear();
      }
      if (isTurnEnd) activityPatch.lastTurnEnd = env;
      if (isCall) {
        activityPatch.turnToolCount = this.snap.turnToolCount + 1;
        const callId = typeof env.payload?.call_id === "string" ? env.payload.call_id : "";
        const toolName = typeof env.payload?.tool === "string" ? env.payload.tool : "tool";
        if (callId) this.activityOutstanding.set(callId, toolName);
        activityPatch.turnLiveToolName = toolName;
      }
      if (isResult) {
        const callId = typeof env.payload?.call_id === "string" ? env.payload.call_id : "";
        if (callId) this.activityOutstanding.delete(callId);
        activityPatch.turnLiveToolName = this.activityOutstanding.size ? Array.from(this.activityOutstanding.values()).pop()! : "";
      }
      this.patch({ rawEnvelopes: [...this.snap.rawEnvelopes, env], envelopeCount: this.snap.envelopeCount + 1, ...(isWrite ? { writeCount: this.snap.writeCount + 1 } : {}), ...activityPatch });
    }
    this.envelopeToRows(sessionId, env);
    this.noteSkipped(env);
  }

  /** T4 (v0.12): an entry that made no transcript row of its own is TRANSCRIPT_ROW_SKIPPED, with the
   *  reason the controller's own table gives; a row it made is drawn by Row.tsx, or folded into its
   *  call's card by Transcript.tsx. Sprint 524: reads from `rowSeqs` instead of scanning transcript. */
  private noteSkipped(env: RecordEnvelope): void {
    if (typeof env.seq !== "number" || this.paneId === null) return;
    if (this.rowSeqs.has(env.seq)) return;
    const reason = env.kind === EnvelopeKind.ToolProgress
      ? TranscriptRowSkippedReason.FOLDED
      : KIND_DISPOSITION_BY_VALUE[env.kind] === "ignored" ? TranscriptRowSkippedReason.HIDDEN_KIND : TranscriptRowSkippedReason.OTHER;
    // Sprint 532: accumulate into the frame's batch; emitBatchSummaries fires one TRANSCRIPT_ROWS_SKIPPED
    // at flush. last_seq is the highest skipped seq in the batch, which T4 reads to advance the pane's
    // answered high-water (electron/invariants.ts).
    this.batchSkipCount += 1;
    this.batchSkipReasons[reason] = (this.batchSkipReasons[reason] ?? 0) + 1;
    if (env.seq > this.batchSkipLastSeq) this.batchSkipLastSeq = env.seq;
  }

  /** The envelope's effect on the snapshot: a transcript row, a state change, or nothing. */
  private envelopeToRows(sessionId: string, env: RecordEnvelope): void {
    const payload = env.payload ?? {};
    switch (env.kind) {
      case EnvelopeKind.SessionStarted: {
        const driver = payload.driver_model != null ? String(payload.driver_model) : this.snap.driver;
        const bundle = payload.bundle == null ? this.snap.bundleSlug : String(payload.bundle);
        this.patch({ driver, bundleSlug: bundle });
        // UI sprint 182: a run's pane has no manifest; its record names the worktree it works in.
        if (this.snap.viewOnly && payload.workspace_path) {
          this.patch({ workspacePath: String(payload.workspace_path), workspaceShape: String(payload.workspace_shape ?? "") || null });
        }
        // A fresh session's record exists from its first turn, and this
        // envelope is read off it: fetch the graph here if nothing (an
        // attach) loaded it yet.
        if (!this.snap.topologyGraph) {
          this.loadTopologyGraph(sessionId).catch(() => undefined);
        }
        return;
      }
      case EnvelopeKind.UserMessage: {
        const text = String(payload.text ?? "");
        // A message after a SessionEnded means the session resumed on the same record.
        if (this.snap.endedReason != null) this.patch({ endedReason: null });
        // Sprint 501: a message on the record after a park is a turn running, whoever sent it: a message
        // queued while the last turn ran starts on the server with no sendTurn here. The pane stayed
        // parked, and Esc, which interrupts only a running turn, did nothing (Substrate Next, 2026-11-15:
        // TURN_PARKED, then UserMessage and the server's TURN_ACCEPTED, then two Esc with no action).
        if (this.snap.parkReason != null) this.patch({ parkReason: null });
        // Replace the local echo appended in sendTurn. The row moves to the end: envelopes arrive
        // in seq order, and record frames that were still arriving when the echo went up (a
        // reattach's backlog) belong above the message, not below it. Sprint 451: the echo is the oldest one
        // still waiting with this text (identity, not the first row with the same words: a refused echo
        // waits for nothing); with none waiting, the message is someone else's or a replay, and is added.
        const transcript = this.snap.transcript;
        const waitingSeq = this.waitingEchoes.find((seq) => transcript.some((row) => row.seq === seq && row.text === text));
        if (waitingSeq !== undefined) this.waitingEchoes.splice(this.waitingEchoes.indexOf(waitingSeq), 1);
        const echoIndex = waitingSeq === undefined ? -1 : transcript.findIndex((row) => row.seq === waitingSeq);
        const rest = echoIndex >= 0
          ? [...transcript.slice(0, echoIndex), ...transcript.slice(echoIndex + 1)]
          : transcript;
        // Sprint 452: the record's attachments (with what the model read) replace the echo's chips.
        const recorded = Array.isArray(payload.attachments) ? (payload.attachments as { kind: string; label: string; ref: string; text?: string }[]) : undefined;
        const echoed = echoIndex >= 0 ? transcript[echoIndex] : { kind: env.kind, role: "user", text };
        const row = recorded?.length ? { ...echoed, attachments: recorded } : echoed;
        // Sprint 444: the echo's save warning moves with it and stays under the message.
        const warningSeq = echoIndex >= 0 ? this.saveWarnings.get(transcript[echoIndex].seq) : undefined;
        const warning = warningSeq === undefined ? undefined : rest.find((r) => r.seq === warningSeq);
        if (warningSeq !== undefined) this.saveWarnings.delete(transcript[echoIndex].seq);
        if (typeof env.seq === "number") this.rowSeqs.add(env.seq);
        // Sprint 723: with no echo to replace (a replayed record, or someone else's message) the row is an append,
        // done in place like every other row of a batch; copying the whole transcript for each message made a
        // replay cost the square of its length.
        if (echoIndex < 0) { this.appendTranscript({ ...row, seq: env.seq } as TranscriptRow); return; }
        this.patch({ transcript: [...rest.filter((r) => r !== warning), { ...row, seq: env.seq } as TranscriptRow, ...(warning ? [warning] : [])] });
        return;
      }
      case EnvelopeKind.ModelReply: {
        const replyKey = `${typeof payload.turn_index === "number" ? payload.turn_index : 0}:${typeof payload.step === "number" ? payload.step : 0}`;
        const streamedSeq = this.replyRowSeq.get(replyKey);
        if (streamedSeq !== undefined) {
          this.replyRowSeq.delete(replyKey);
          const finalText = typeof payload.text === "string" ? payload.text : "";
          this.patch({
            transcript: finalText === ""
              ? this.snap.transcript.filter((r) => r.seq !== streamedSeq)
              : this.snap.transcript.map((r) => (r.seq === streamedSeq ? { ...r, text: finalText } : r)),
          });
          return;
        }
        // Vocabulary v0.3: a model call that only requests a tool writes a ModelReply with no text.
        if (!String(payload.text ?? "")) return;
        this.appendTranscript({
          seq: env.seq, kind: env.kind, role: "model",
          text: String(payload.text ?? ""),
        });
        return;
      }
      case EnvelopeKind.ModelThinking: {
        // Kernel sprint 554 (vocabulary § AI): the model's thinking, drawn as one dimmed row per
        // (turn, step). The kernel emits one frame under 64 KiB and several above it; the chunks
        // fold by `turn:step` so the transcript shows one row that grows as later chunks land.
        const turn = typeof payload.turn_index === "number" ? payload.turn_index : 0;
        const step = typeof payload.step === "number" ? payload.step : 0;
        const chunk = typeof payload.chunk === "string" ? payload.chunk : "";
        const key = `${turn}:${step}`;
        const seq = this.thinkingRowSeq.get(key);
        if (seq !== undefined) {
          this.patch({
            transcript: this.snap.transcript.map((r) =>
              r.seq === seq ? { ...r, text: r.text + chunk } : r,
            ),
          });
          return;
        }
        this.appendTranscript({ seq: env.seq, kind: env.kind, role: "thinking", text: chunk });
        if (typeof env.seq === "number") this.thinkingRowSeq.set(key, env.seq);
        return;
      }
      case EnvelopeKind.ModelReplyFragment: {
        const turn = typeof payload.turn_index === "number" ? payload.turn_index : 0;
        const step = typeof payload.step === "number" ? payload.step : 0;
        const chunk = typeof payload.chunk === "string" ? payload.chunk : "";
        const key = `${turn}:${step}`;
        const seq = this.replyRowSeq.get(key);
        if (seq !== undefined) {
          this.patch({
            transcript: this.snap.transcript.map((r) =>
              r.seq === seq ? { ...r, text: r.text + chunk } : r,
            ),
          });
          return;
        }
        this.appendTranscript({ seq: env.seq, kind: EnvelopeKind.ModelReply, role: "model", text: chunk });
        if (typeof env.seq === "number") this.replyRowSeq.set(key, env.seq);
        return;
      }
      case EnvelopeKind.FinalAnswer: {
        // A bail-final answer with distinct text still shows; a normal duplicate
        // of the preceding ModelReply is skipped so the transcript doesn't
        // double-print.
        const text = String(payload.text ?? "");
        const last = this.snap.transcript[this.snap.transcript.length - 1];
        if (!text || (last && last.role === "model" && last.text === text)) return;
        this.appendTranscript({ seq: env.seq, kind: env.kind, role: "warning", text });
        return;
      }
      case EnvelopeKind.ToolCall: {
        // Phase 8 · 21a: carry the tool name, call_id, args, and step
        // onto the row so the shell can preview the first arg and
        // open the card without a second envelope walk.
        const toolName = payload.tool ? String(payload.tool) : "";
        const callId = payload.call_id ? String(payload.call_id) : "";
        const args = Array.isArray(payload.args)
          ? payload.args.map((a) => (typeof a === "string" ? a : JSON.stringify(a)))
          : [];
        const step = typeof payload.step === "number" ? payload.step : undefined;
        const preview = args.length ? args[0] : "";
        const callKey = callId ? `${callId}@${env.seq}` : "";
        if (callId) this.openCallKey.set(callId, callKey);
        // Kernel K286: a harness driver's call to Substrate's tools over MCP is Substrate's own
        // ToolCall with origin `mcp`; the row says so.
        const route = payload.origin === "mcp" ? "mcp" : undefined;
        const name = route ? `${toolName} (mcp)` : toolName;
        this.appendTranscript({
          seq: env.seq, kind: env.kind, role: "tool",
          text: preview ? `${name} ${preview}` : `call ${name}`,
          toolName, callId, callKey, args, toolStep: step, toolRoute: route,
        });
        this.replyRowSeq.clear();
        this.thinkingRowSeq.clear();
        // UI sprint 183: a delegate call made now (not read back from an old record) opens its
        // children's panes as they start.
        if (toolName === "delegate" && callId && typeof env.t === "number" && Date.now() / 1000 - env.t < 60) {
          this.delegateCalls.set(callId, env.t - 1);  // a second's slack for clock rounding
          void this.refreshChildren();
        }
        return;
      }
      case EnvelopeKind.HarnessToolCall: {
        // UI sprints 129, 131: a harness driver's call to its OWN tool inside one model step,
        // read from its stream. Same card as a ToolCall; the row says `(harness)`.
        const toolName = payload.tool ? String(payload.tool) : "";
        const callId = payload.call_id ? String(payload.call_id) : "";
        const route = "harness";
        const raw = payload.args && typeof payload.args === "object" ? payload.args : {};
        const args = Object.entries(raw as Record<string, unknown>).map(
          ([k, v]) => `${k}=${typeof v === "string" ? v : JSON.stringify(v)}`,
        );
        const first = Object.values(raw as Record<string, unknown>)[0];
        const preview = first === undefined ? "" : typeof first === "string" ? first : JSON.stringify(first);
        const step = typeof payload.step === "number" ? payload.step : undefined;
        const callKey = callId ? `${callId}@${env.seq}` : "";
        if (callId) {
          this.openCallKey.set(callId, callKey);
          this.harnessToolNames.set(callId, toolName);
        }
        this.appendTranscript({
          seq: env.seq, kind: env.kind, role: "tool",
          text: `${toolName} (${route})${preview ? ` ${preview}` : ""}`,
          toolName, callId, callKey, args, toolStep: step, toolRoute: route,
        });
        this.replyRowSeq.clear();
        this.thinkingRowSeq.clear();
        return;
      }
      case EnvelopeKind.HarnessToolResult: {
        const callId = payload.call_id ? String(payload.call_id) : "";
        const toolName = this.harnessToolNames.get(callId) ?? "";
        const ok = payload.ok !== false;
        const output = typeof payload.output === "string" ? payload.output : "";
        const callKey = this.openCallKey.get(callId) ?? callId;
        this.appendTranscript({
          seq: env.seq, kind: env.kind, role: "tool",
          text: ok ? `${toolName} → ok` : `${toolName} → err`,
          toolName, callId, callKey, output: ok ? output : "", error: ok ? "" : output, toolOk: ok,
        });
        return;
      }
      case EnvelopeKind.ToolProgress: {
        // Phase 8 item 8: append a chunk under the ToolCall row's card.
        // The chunk may be empty on eof (marker only). We build a fresh
        // progressByCallId map so the setState triggers a re-render.
        const callId = payload.call_id ? String(payload.call_id) : "";
        if (!callId) return;
        const key = this.openCallKey.get(callId) ?? callId;
        const chunk = typeof payload.chunk === "string" ? payload.chunk : "";
        const eof = payload.eof === true;
        const prior = this.snap.progressByCallId[key] ?? { text: "", eof: false, droppedLines: 0 };
        if (this.draining && this.batchChunks) {
          if (!this.batchChunks.has(key)) this.batchChunks.set(key, [prior.text]);
          this.batchChunks.get(key)!.push(chunk);
          this.snap.progressByCallId[key] = { text: prior.text, eof: prior.eof || eof, droppedLines: prior.droppedLines };
          this.dirtyProgress = true;
        } else {
          const trimmed = trimStreamText(prior.text + chunk);
          const nextEntry = { text: trimmed.text, eof: prior.eof || eof, droppedLines: prior.droppedLines + trimmed.droppedLines };
          this.patch({
            progressByCallId: { ...this.snap.progressByCallId, [key]: nextEntry },
          });
        }
        return;
      }
      case EnvelopeKind.ToolResult: {
        // Phase 8 · 21b: carry the output/error onto the row. The
        // matching ToolCall row is looked up by call_id at render.
        const toolName = payload.tool ? String(payload.tool) : "";
        const callId = payload.call_id ? String(payload.call_id) : "";
        {
          const since = this.delegateCalls.get(callId);
          if (since !== undefined) {
            this.delegateCalls.delete(callId);
            void this.refreshChildren(since);
          }
        }
        const ok = payload.ok !== false;
        const err = payload.error ? String(payload.error) : "";
        const rawOutput = payload.output;
        const output = typeof rawOutput === "string"
          ? rawOutput
          : rawOutput === undefined || rawOutput === null
            ? ""
            : JSON.stringify(rawOutput);
        const step = typeof payload.step === "number" ? payload.step : undefined;
        const callKey = this.openCallKey.get(callId) ?? callId;
        if (toolName.startsWith("bash")) void this.refreshTasks(); // UI sprint 105
        this.appendTranscript({
          seq: env.seq, kind: env.kind, role: "tool",
          text: ok ? `${toolName} → ok` : `${toolName} → err ${err}`,
          toolName, callId, callKey, output, error: err, toolOk: ok, toolStep: step,
        });
        // Seal any ToolProgress stream for this callId — the paired
        // ToolResult is the definitive close, regardless of whether the
        // tool emitted an explicit eof=true chunk.
        if (callKey && this.snap.progressByCallId[callKey]) {
          const entry = this.snap.progressByCallId[callKey];
          if (!entry.eof) {
            if (this.draining) {
              entry.eof = true;
              this.dirtyProgress = true;
            } else {
              this.patch({
                progressByCallId: {
                  ...this.snap.progressByCallId,
                  [callKey]: { text: entry.text, eof: true, droppedLines: entry.droppedLines },
                },
              });
            }
          }
        }
        return;
      }
      case EnvelopeKind.Park:
      case EnvelopeKind.Returned: {
        // `Returned` ends a turn (vocabulary v0.3); records written before it end with `Park`,
        // whose reasons read as Returned's (§ K.3).
        const raw = String(payload.reason ?? "");
        const reason = LEGACY_PARK_REASONS[raw] ?? raw;
        const detail = String(payload.detail ?? "");
        this.patch({ parkReason: reason });
        this.refreshLanguage(); // UI sprint 169: the turn's measurements are on the record
        // A park with a non-happy reason names its cause. `model_error`
        // is the primary one: the ProducerFailed's `error` field carries
        // the exception (a network hiccup, a 502 from the provider, a
        // schema error). Surface it as a warning row so the user sees
        // WHY the turn ended, not just that it did. `replied` and
        // `interrupted` carry their meaning in the reason and get no detail.
        if (detail) {
          const shaped = summariseModelError(detail);
          this.appendTranscript({
            seq: env.seq - 0.5, kind: "ModelError", role: "warning",
            text: `! model_error: ${shaped}`,
          });
        }
        this.appendTranscript({
          seq: env.seq, kind: env.kind, role: "park",
          // In a run's pane the topology writes the next message, so it is never the person's turn.
          text: this.snap.viewOnly ? `· returned (${reason})` : `· returned (${reason}) — your turn`,
        });
        this.emit(Signal.TURN_PARKED, { park_reason: reason });
        return;
      }
      case EnvelopeKind.SessionEnded: {
        const raw = String(payload.reason ?? "server_end");
        const reason = LEGACY_SESSION_END_REASONS[raw] ?? raw;
        this.endedEmittedFor = sessionId;
        this.appendTranscript({
          seq: env.seq, kind: env.kind, role: "ended",
          text: `session ended (${reason})`,
        });
        // The stream stays open: in a resumed session's record this SessionEnded is history, and
        // the turns after it are still to come. The server ends the stream (an `end` event) when
        // the record's last frame is a RunFinalised; sendTurn reopens it to resume.
        this.patch({ endedReason: reason });
        this.emit(Signal.SESSION_ENDED_LOCAL, { reason });
        return;
      }
      case EnvelopeKind.BackgroundTaskEnded: {
        // UI sprint 104: a bash background task of this session ended; the model was told too.
        void this.refreshTasks();
        const id = String(payload.task_id ?? "");
        const how = payload.status === TaskStatus.EXITED
          ? `exited ${payload.exit ?? "?"}`
          : `stopped (${String(payload.stopped_because ?? "")})`;
        const cmd = String(payload.command ?? "").slice(0, 80);
        this.appendTranscript({ seq: env.seq, kind: env.kind, role: "system", text: `task ${id} ${how} · ${cmd}` });
        return;
      }
      case EnvelopeKind.TopologyRunStarted: {
        // Kernel K330 (§ Z.1): this session started a run; it returns at once. The shell opens a
        // pane per run session for a run that starts now (`t` within a minute), not for one read
        // back from an older record.
        const runId = String(payload.run_id ?? "");
        const topology = String(payload.topology ?? "");
        const sessions = Array.isArray(payload.sessions) ? payload.sessions : [];
        this.appendTranscript({
          seq: env.seq, kind: env.kind, role: "system",
          text: `run ${runId} · ${topology} started · /run stop ${runId} stops it, /run focus ${runId} shows it`,
        });
        this.emit(Signal.RUN_STARTED, { run_id: runId, topology, sessions, t: env.t ?? null });
        void this.refreshRuns();
        return;
      }
      case EnvelopeKind.TopologyRunEnded: {
        const report = (payload.report ?? null) as Record<string, unknown> | null;
        const said = report ? String(report.reply || "").trim() : "";
        this.appendTranscript({
          seq: env.seq, kind: env.kind, role: "system",
          text: `run ${String(payload.run_id ?? "")} · ${String(payload.topology ?? "")} ended ${String(payload.outcome ?? "")}${said ? ` · ${said.split("\n")[0].slice(0, 160)}` : ""}`,
        });
        void this.refreshRuns();
        return;
      }
      case EnvelopeKind.ReportWritten: {
        const files = Array.isArray(payload.files) ? payload.files.length : 0;
        const head = `report · ${String(payload.outcome ?? "")}${payload.branch ? ` · branch ${String(payload.branch)}` : ""} · ${files} file${files === 1 ? "" : "s"}`;
        this.appendTranscript({ seq: env.seq, kind: env.kind, role: "system", text: head });
        return;
      }
      case EnvelopeKind.SessionChanged: {
        // Kernel K274 (session vocabulary § P.4): the session's driver, bundle, reminder line or
        // date differs from the record; the model was told the same line beside the message.
        const field = String(payload.field ?? "");
        const text = field === "per_turn"
          ? "environment update: the reminder line beside each message changed"
          : `environment update: ${field} changed from ${String(payload.old ?? "") || "(none)"} to ${String(payload.new ?? "") || "(none)"}`;
        this.appendTranscript({ seq: env.seq, kind: env.kind, role: "system", text });
        return;
      }
      case EnvelopeKind.SessionWarning: {
        // SessionWarning names its condition in `kind`; a failed prompt source adds
        // `source_name` and the error in `detail` (session vocabulary § J, § N).
        const parts = [String(payload.kind ?? "warning")];
        if (payload.source_name) parts.push(String(payload.source_name));
        if (payload.detail) parts.push(String(payload.detail));
        this.appendTranscript({
          seq: env.seq, kind: env.kind, role: "warning",
          text: `warning: ${parts.join(" · ")}`,
        });
        return;
      }
      case EnvelopeKind.TranscriptCompacted: {
        // Session vocabulary § D, § S.4: `dropped_seq_range` is one pair, or absent when only
        // tool output was cleared; `cleared_through_seq` is the clearing boundary (v0.7). A record
        // before v0.7 can repeat the same cut on every turn; a cut equal to the last one adds no row.
        const range = Array.isArray(payload.dropped_seq_range) ? payload.dropped_seq_range : null;
        const cleared = typeof payload.cleared_through_seq === "number" ? payload.cleared_through_seq : null;
        const cut = JSON.stringify([cleared, range]);
        if (cut === this.lastCompactionCut) return;
        this.lastCompactionCut = cut;
        const parts: string[] = [];
        if (range) parts.push(`earlier turns dropped (seq ${range[0]}–${range[1]})`);
        if (cleared !== null) parts.push(`older tool output cleared (results through seq ${cleared})`);
        if (!parts.length) parts.push("compacted");
        this.appendTranscript({
          seq: env.seq, kind: env.kind, role: "system",
          text: `— prompt history: ${parts.join("; ")}`,
        });
        return;
      }
      case EnvelopeKind.InputBuildFailed: {
        const error = payload.error ? String(payload.error) : "trigger input could not be built";
        this.appendTranscript({
          seq: env.seq, kind: env.kind, role: "warning",
          text: `! input build failed: ${error}`,
        });
        return;
      }
      case EnvelopeKind.RunFinalised: {
        const transcript = this.snap.transcript;
        const lastTool = [...transcript].reverse().find((r) => r.kind === EnvelopeKind.ToolCall);
        if (lastTool && lastTool.callId) {
          const hasResult = transcript.some(
            (r) => r.kind === EnvelopeKind.ToolResult && r.callId === lastTool.callId,
          );
          if (!hasResult) {
            this.appendTranscript({
              seq: env.seq - 0.5, kind: "OrphanedToolCall", role: "warning",
              text: `! tool call ${lastTool.toolName ?? "?"} never returned — the run ended`,
            });
          }
        }
        return;
      }
      case EnvelopeKind.PredicateQuarantined: {
        // A Trigger's predicate or input builder raised and the kernel quarantined it: the
        // session cannot take that path again this run. Without this row the user saw nothing.
        const trig = String(payload.trigger_id ?? "?");
        const why = payload.error ? String(payload.error) : String(payload.reason ?? "quarantined");
        this.appendTranscript({
          seq: env.seq, kind: env.kind, role: "warning",
          text: `! trigger ${trig} quarantined: ${why}`,
        });
        return;
      }
      case EnvelopeKind.ProducerEmittedInvalidEvent: {
        const producer = payload.producer as { kind?: string } | undefined;
        const at = payload.at_path ? ` at ${String(payload.at_path)}` : "";
        this.appendTranscript({
          seq: env.seq, kind: env.kind, role: "warning",
          text: `! ${producer?.kind ?? "a producer"} emitted an invalid event${at}: ${String(payload.reason ?? "")}`,
        });
        return;
      }
      default: {
        if (!(env.kind in KIND_DISPOSITION_BY_VALUE)) {
          // A kind the generated vocabulary does not know: the kernel emits something
          // scripts/gen_kinds.py did not see. Loud in the console, not silent.
          console.warn(`[session_controller] unknown envelope kind ${env.kind} at seq ${env.seq}`);
        }
        return;
      }
    }
  }

  /** Close the stream on a SessionEnded and keep the session bound. An
   * ended session stays resumable (Peter's ruling 2026-09-25, server-side
   * in session_registry.turn_sync): the next sendTurn reopens the stream
   * and the server resumes the same record. Attaching an ended session
   * replays its SessionEnded; clearing sessionId here made the next typed
   * line open a brand-new session and wipe the replayed transcript. */
  private closeStreamOnEnd(reason: string): void {
    const sessionId = this.snap.sessionId;
    const hadStream = this.unsubscribeStream != null;
    if (this.unsubscribeStream) { this.unsubscribeStream(); this.unsubscribeStream = null; }
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    this.patch({ connection: PaneDrawnConnection.CLOSED, endedReason: reason });
    // Emit STREAM_CLOSED once, when this call is the one that closed it;
    // the client-side onClose callback races the patched snapshot.
    if (hadStream && sessionId) this.emit(Signal.STREAM_CLOSED, { session_id: sessionId });
  }

  /** Close the stream and unbind the session — an explicit endSession.
   * The next typed line opens a new session. */
  private forceClose(reason: string): void {
    this.closeStreamOnEnd(reason);
    this.patch({ sessionId: null, sessionName: null, turnIndex: 0 });
  }

  private appendTranscript(row: TranscriptRow): void {
    if (typeof row.seq === "number") this.rowSeqs.add(row.seq);
    const isResult = row.kind === EnvelopeKind.ToolResult || row.kind === EnvelopeKind.HarnessToolResult;
    const rKey = isResult ? (row.callKey ?? row.callId) : undefined;
    if (this.draining) {
      this.snap.transcript.push(row);
      this.dirtyTranscript = true;
      if (rKey) { this.snap.resultByCallId[rKey] = row; this.dirtyResults = true; }
    } else {
      const resultPatch = rKey ? { resultByCallId: { ...this.snap.resultByCallId, [rKey]: row } } : {};
      this.patch({ transcript: [...this.snap.transcript, row], ...resultPatch });
    }
  }

  private patch(delta: Partial<Snapshot>): void {
    const next = { ...this.snap, ...delta };
    // Sprint 723: a patch that replaces a collection raises its version, as a batch's append does at its flush.
    if (delta.rawEnvelopes !== undefined) next.envelopesVersion = this.snap.envelopesVersion + 1;
    if (delta.transcript !== undefined) next.transcriptVersion = this.snap.transcriptVersion + 1;
    if (delta.progressByCallId !== undefined) next.progressVersion = this.snap.progressVersion + 1;
    if (delta.resultByCallId !== undefined) next.resultsVersion = this.snap.resultsVersion + 1;
    this.snap = next;
    if (!this.draining) {
      for (const listener of this.listeners) listener(this.snap);
    }
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) listener(this.snap);
  }
}

/** Pull a readable kernel out of a wrapped model-producer error. The raw
 * text is a `RuntimeError('<Responder> failed after N attempts: ...')`
 * carrying a chain of HTTPStatusError + body JSON + Go dial errors from
 * Ollama. Match the common cases first; fall back to a trimmed original.
 * The full text stays on the record's Park.detail — this is display shaping. */
export function summariseModelError(raw: string): string {
  // `dial tcp: lookup <host>: <reason>` — the DNS / connection kernel.
  const dial = raw.match(/dial tcp: lookup ([^:"'\\]+): ([^"'\\]+)/);
  if (dial) return `network — could not reach ${dial[1]} (${dial[2].trim()})`;
  // `Server error 'NNN <Reason>' for url '<url>'`
  const http = raw.match(/Server error '(\d{3}) ([^']+)'/);
  if (http) {
    const [, code, reason] = http;
    if (code === "429") return `provider rate limited (429 ${reason})`;
    if (code === "502" || code === "503" || code === "504") return `provider unavailable (${code} ${reason})`;
    return `provider returned ${code} ${reason}`;
  }
  // Timeout signature.
  // The count is the responder's own (`OllamaResponder(<model>) failed after <max_retries> attempts`,
  // substrate adapters/models.py); sprint 339 (plan row F4, F340) reads it, where the line always said
  // 3. A timeout whose text carries no count reads as before.
  if (/(timeout|timed out|deadline exceeded)/i.test(raw)) {
    const tries = raw.match(/failed after (\d+) attempts/);
    return `provider timed out — no response after ${tries ? tries[1] : "3"} attempts`;
  }
  // Anti-spin bail (loop guarded).
  if (/stopped after \d+ failed tool call/i.test(raw)) return `tool bail: model called the same failing tool repeatedly and was stopped`;
  // Fallback: strip Python-wrapper crust and cap at 200 chars.
  const stripped = raw
    .replace(/^RuntimeError\(['"](.+?)['"]\)$/s, "$1")
    .replace(/\\n/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (stripped.length <= 200) return stripped;
  // UI sprint 160: an OSError ends with the path it failed on (`…: '<path>'`); the cap shortens the
  // text before it and keeps the path whole, since the path is what the reader acts on.
  const os = stripped.match(/^(.*): '([^']+)'$/s);
  if (os) return `${os[1].length > 160 ? os[1].slice(0, 160) + "…" : os[1]}: '${os[2]}'`;
  return stripped.slice(0, 200) + "…";
}


function rowFrom(s: RawSession, status: SessionRow["status"]): SessionRow {
  const short = (s.session_id ?? "").slice(0, 12);
  return {
    sessionId: s.session_id ?? "",
    name: s.name ?? (short ? `${short}…` : "session"),
    driver: s.driver ?? "?",
    status,
    workspacePath: s.workspace ?? null,
    workspaceShape: s.workspace_shape ?? null,
    createdAt: typeof s.created_at === "number" ? s.created_at : 0,
  };
}

// The assay endpoints send substrate's field names (daemon/runs/routes_records.py `_assays_index`, `_assay_report`).
function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

function assayRowFrom(r: Record<string, unknown>): AssayRow {
  return {
    name: str(r.name) ?? "",
    fingerprint: str(r.fingerprint),
    strongModel: str(r.strong_model),
    weakModels: strs(r.weak_models),
    margin: num(r.margin),
    trials: num(r.trials),
    nCells: num(r.n_cells) ?? 0,
    arms: strs(r.arms),
  };
}

function assayArmFrom(a: Record<string, unknown>): AssayArm {
  const counts: Record<string, number> = {};
  if (isRecord(a.verdict_counts)) for (const [k, v] of Object.entries(a.verdict_counts)) { const n = num(v); if (n !== null) counts[k] = n; }
  return {
    arm: str(a.arm) ?? "",
    role: str(a.role) ?? "",
    nCases: num(a.n_cases) ?? 0,
    passes: num(a.passes) ?? 0,
    passRate: num(a.pass_rate) ?? 0,
    passAt1: num(a.pass_at_1) ?? 0,
    complete: a.complete === true,
    deltaPassK: num(a.delta_pass_k),
    ciLow: num(a.ci_low),
    ciHigh: num(a.ci_high),
    equivalence: str(a.equivalence),
    fdrSignificant: typeof a.fdr_significant === "boolean" ? a.fdr_significant : null,
    completionTokens: num(a.completion_tokens) ?? 0,
    elapsedMs: num(a.elapsed_ms) ?? 0,
    modelCalls: num(a.model_calls) ?? 0,
    verdictCounts: counts,
  };
}

function assayReportFrom(d: Record<string, unknown>): AssayReport {
  const report = isRecord(d.report) ? d.report : {};
  const meta = isRecord(d.meta) ? d.meta : {};
  const check = isRecord(report.control_check) ? report.control_check : {};
  const unpub = Array.isArray(report.unpublishable) ? report.unpublishable.filter(isRecord) : [];
  return {
    name: str(d.name) ?? "",
    suite: str(report.suite) ?? "",
    primaryMetric: str(report.primary_metric) ?? "",
    nullRule: str(report.null_rule) ?? "",
    controlCheck: { state: str(check.state) ?? "", detail: str(check.detail) ?? "" },
    controlArm: str(report.control_arm),
    unpublishable: unpub.map((row) => ({ arm: str(row.arm) ?? "", gradedRate: num(row.graded_rate) ?? 0, threshold: num(row.threshold) ?? 0, reason: str(row.reason) ?? "" })),
    provenance: str(meta._provenance),
    margin: num(meta.margin),
    arms: (Array.isArray(report.arms) ? report.arms.filter(isRecord) : []).map(assayArmFrom),
  };
}
