// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// web/vm/index.ts — barrel re-exports for the Presentation Model.
//
// Views import from `./vm` and never need to know which file holds
// which piece.

export type {
  ConnectionState,
  ProducerNode,
  RecordEnvelope,
  SessionRow,
  Snapshot,
  TopologyGraph,
  TranscriptRow,
  TriggerEdge,
  WorkspaceRow,
} from "./types";
export { isToolCallRow, isToolResultRow } from "./types";
export type {
  FetchOpts,
  FetchResult,
  StreamHandlers,
  SubstrateClient,
  Unsubscribe,
} from "../transport/substrate_client";
export { BrowserSubstrateClient } from "../transport/substrate_client";
export type { ControllerEvent, OpenSessionRequest } from "./session_controller";
export { SessionController } from "./session_controller";
export type { PaneEvent, PaneRegistryDeps } from "./pane_registry";
export { PaneRegistry } from "./pane_registry";
