// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { RecordEnvelope, TranscriptRow } from "./record_view/record_types";
import type { ConnectionState } from "./record_view/record_follower";
import type { BackgroundTaskRow, RunRow } from "./run_record/run_record_types";
import type { BundleRow, SessionRow, WorkspaceRow } from "./catalog/catalog_wire";
import type { LanguageView, TopologyGraph } from "./projections/projection_types";

/** The full read-model. Every View pulls its fields from here. */
export interface PaneView {
  sessionId: string | null;
  sessionName: string | null;
  driver: string | null;
  bundleSlug: string | null;
  /** UI sprint 143 (kernel K296): the Length and Tone positions; null is the default. */
  length: string | null;
  tone: string | null;
  /** Kernel K334 (vocabulary § Y): how readily the model hands work to a topology; null is the
   * default. */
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
   *  recorded up to this seq; `/language` (or `open`) bumps the tick and the meta view opens the
   *  lens. */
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
   *  `cli_versions: {claude: {families:[{id,label,default_pin,pins:[{id,label}]}], default_family},
   *  ...}`. Family row expands into its pins. A CLI without families has no
   *  version picker. Null when loadDriverRoster has not run yet. */
  cliVersions: Record<
    string,
    {
      families: {
        id: string;
        label: string;
        default_pin: string | null;
        pins: { id: string; label: string }[];
      }[];
      default_family: string | null;
    }
  > | null;
  reasoningLevels: Record<
    string,
    { levels: string[]; default: string | null; can_disable: boolean }
  >;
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
  /** Sprint 723: `rawEnvelopes`, `transcript`, `progressByCallId` and `resultByCallId` grow in
   *  place while the controller folds a batch: the same array or map for as long as the session is
   *  bound, never copied per frame. These four numbers change whenever the collection they name
   *  changes (an append, a replaced row, a new session), so a reader that memoizes on a collection
   *  compares its version, not its reference. */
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
  /** Sprint 530: the name of the most recently opened tool call in the current turn (empty when
   * none is open). */
  turnLiveToolName: string;
}
