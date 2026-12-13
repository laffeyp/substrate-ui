// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// web/controller/index.ts — barrel re-exports for the Presentation Model.
//
// Views import from `./vm` and never need to know which file holds
// which piece.

export type { ConnectionState } from "./record_view/record_follower";
export type {
  LanguageLane,
  LanguageLine,
  LanguageView,
  ProducerNode,
  TopologyGraph,
  TriggerEdge,
} from "./projections/projection_types";
export type { RecordEnvelope, TranscriptRow } from "./record_view/record_types";
export type { SessionRow, WorkspaceRow } from "./catalog/catalog_wire";
export type { PaneView } from "./pane_view";
export type { SlashCatalogEntry } from "./input/slash_commands";
export { isToolCallRow, isToolResultRow } from "./record_view/record_types";
export type {
  FetchOpts,
  FetchResult,
  StreamHandlers,
  SubstrateClient,
  Unsubscribe,
} from "../transport/substrate_client";
export type { ControllerEvent, OpenSessionRequest } from "./run_controller";
export { RunController } from "./run_controller";
export type { PaneEvent, PaneRegistryDeps } from "./binding/pane_registry";
export { PaneRegistry } from "./binding/pane_registry";
