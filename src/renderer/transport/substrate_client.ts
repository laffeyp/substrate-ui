// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// src/renderer/transport/substrate_client.ts — the SubstrateClient port.
//
// The Presentation Model talks to substrate through this interface. The page plugs in
// `ElectronSubstrateClient` (src/renderer/transport/pane_port_client.ts); a test harness plugs in
// its own adapter without touching the controller.

import type { RecordEnvelope } from "../controller/record_view/record_types";

export interface FetchOpts {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs?: number;
}

export type FetchResult<T> =
  { ok: true; data: T } | { ok: false; status: number; failureClass: string; detail: string };

export interface StreamHandlers {
  onEnvelope: (env: RecordEnvelope) => void;
  onOpen?: () => void;
  onClose?: () => void;
  onError?: (err: unknown) => void;
}

export type Unsubscribe = () => void;

export interface SubstrateClient {
  fetchJson<T>(path: string, opts?: FetchOpts): Promise<FetchResult<T>>;
  streamRecord(sessionId: string, sinceSeq: number, handlers: StreamHandlers): Unsubscribe;
  streamRecordByPath(recordRoot: string, sinceSeq: number, handlers: StreamHandlers): Unsubscribe;
}
