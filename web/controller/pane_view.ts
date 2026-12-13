// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { RecordViewFields } from "./record_view/record_types";
import type { BackgroundTaskRow, RunRow } from "./run_record/run_record_types";
import type { BundleRow, SessionRow, WorkspaceRow } from "./catalog/catalog_wire";
import type { LanguageView, TopologyGraph } from "./projections/projection_types";
import type { PaneDrawnConnection, Signal, SignalPayloads } from "../vocabulary/signals.gen";

export type ConnectionState = PaneDrawnConnection;

export interface PaneView extends RecordViewFields {
  sessionId: string | null;
  sessionName: string | null;
  driver: string | null;
  bundleSlug: string | null;
  length: string | null;
  tone: string | null;
  handoff: string | null;
  think: boolean | null;
  reasoningEffort: string | null;
  workspacePath: string | null;
  workspaceShape: string | null;
  turnIndex: number;
  nextTurnIndex: number;
  turnFailure: { detail: string; atT: number } | null;
  backgroundTasks: BackgroundTaskRow[];
  runs: RunRow[];
  viewOnly: string | null;
  language: LanguageView | null;
  languageOff: boolean;
  languageEnabled: boolean;
  languageClearedSeq: number;
  languageOpenTick: number;
  driverRoster: string[];
  driverDefault: string | null;
  driverGroups: { label: string; entries: string[] }[];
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
