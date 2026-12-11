// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// web/transport/substrate_client.ts — the SubstrateClient port.
//
// The Presentation Model talks to substrate through this interface. The page plugs in
// `ElectronSubstrateClient` (web/transport/pane_port_client.ts); a test harness plugs in its own adapter
// without touching the controller.

import type { RecordEnvelope } from "../controller/record_view/record_types";

export interface FetchOpts {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  /** Abort after this many ms, covering headers AND body (harness client; default 30 s). */
  timeoutMs?: number;
}

/** Result shape carried by every network call so failures are typed. */
export type FetchResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; failureClass: string; detail: string };

/** Callback pair a Controller registers with `streamRecord`. */
export interface StreamHandlers {
  onEnvelope: (env: RecordEnvelope) => void;
  onOpen?: () => void;
  onClose?: () => void;
  onError?: (err: unknown) => void;
}

/** Function returned by `streamRecord` — call to unsubscribe. */
export type Unsubscribe = () => void;

export interface SubstrateClient {
  fetchJson<T>(path: string, opts?: FetchOpts): Promise<FetchResult<T>>;
  streamRecord(sessionId: string, sinceSeq: number, handlers: StreamHandlers): Unsubscribe;
  streamRecordByPath(recordRoot: string, sinceSeq: number, handlers: StreamHandlers): Unsubscribe;
}
