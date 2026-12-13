// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { RecordViewFields } from "./record_view/record_types";
import type { ConnectionState } from "./record_view/record_follower";
import type { BackgroundTaskRow, RunRow } from "./run_record/run_record_types";
import type { BundleRow, SessionRow, WorkspaceRow } from "./catalog/catalog_wire";
import type { LanguageView, TopologyGraph } from "./projections/projection_types";
import type { Signal, SignalPayloads } from "../vocabulary/signals.gen";

/** The full read-model. Every View pulls its fields from here. */
export interface PaneView extends RecordViewFields {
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
  nextTurnIndex: number;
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
}

export interface ViewStore {
  snapshot(): PaneView;
  patch(delta: Partial<PaneView>): void;
  emit<K extends Signal>(tag: K, payload: SignalPayloads[K]): void;
  readonly paneId: number | null;
}
