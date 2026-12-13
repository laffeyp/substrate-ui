// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 072 — useSyncExternalStore adapter for RunController.
//
// RunController exposes `subscribe(listener: (snap) => void):
// Unsubscribe` and `snapshot(): Snapshot`. React's
// useSyncExternalStore wants `(subscribe: (onChange) => Unsub,
// getSnapshot: () => T) => T`. This hook wires the two through
// `window.__vm` (PaneRegistry). Tearing-free reads under React 18
// concurrent rendering.

import { useCallback, useSyncExternalStore } from "react";
import type { PaneView } from "../controller";
import { PaneDrawnConnection } from "../vocabulary/signals.gen";

interface ControllerLike {
  snapshot(): PaneView;
}
interface RegistryLike {
  get(paneId: number): ControllerLike | null;
  subscribe(listener: (paneId: number, snap: PaneView) => void): () => void;
}

const EMPTY_SNAPSHOT: PaneView = {
  sessionId: null,
  sessionName: null,
  driver: null,
  bundleSlug: null,
  length: null,
  tone: null,
  handoff: null,
  think: null,
  reasoningEffort: null,
  workspacePath: null,
  workspaceShape: null,
  turnIndex: 0,
  nextTurnIndex: 0,
  recordTurnIndex: 0,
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

export function usePaneView(paneId: number): PaneView {
  // Subscribe at the registry level, filter by pane id. Reading
  // controller fresh in getSnapshot means a late-arriving spawn is
  // picked up on the next fire; a controller-level subscription
  // that captured `null` at first render never recovered.
  const subscribe = useCallback(
    (onChange: () => void) => {
      const registry = (window as unknown as { __vm?: RegistryLike }).__vm ?? null;
      if (!registry) return () => undefined;
      return registry.subscribe((updatedPaneId) => {
        if (updatedPaneId === paneId) onChange();
      });
    },
    [paneId],
  );
  const getSnapshot = useCallback(() => {
    const registry = (window as unknown as { __vm?: RegistryLike }).__vm ?? null;
    const controller = registry?.get(paneId) ?? null;
    return controller ? controller.snapshot() : EMPTY_SNAPSHOT;
  }, [paneId]);
  return useSyncExternalStore(subscribe, getSnapshot);
}
