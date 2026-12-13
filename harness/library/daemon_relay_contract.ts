// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { DaemonAnswer, RelayCall, StubReply } from "./http_framing";

export interface HangPlant {
  describe(): string;
  stop(): void;
}

export interface RelayRequest {
  connection: number;
  method: string;
  path: string;
  seenAt: number;
  answeredAt: number | null;
  status: number | null;
  complete: boolean;
  cutAt: number | null;
  held: boolean;
  stubbed: boolean;
}

export interface RequestMatch {
  method?: string;
  path: string | RegExp;
}

export interface StubSpec extends RequestMatch {
  answer(
    call: RelayCall,
    daemon: () => Promise<DaemonAnswer>,
  ): StubReply | undefined | Promise<StubReply | undefined>;
}

export interface StubHandle {
  readonly hits: number;
  remove(): void;
}

export interface DaemonWatch extends HangPlant {
  readonly requests: RelayRequest[];
  open(): RelayRequest[];
  peaks(): {
    connections: number;
    requests: number;
    connectionsTotal: number;
    requestsTotal: number;
  };
  stub(spec: StubSpec): StubHandle;
  seen(match: RequestMatch, since?: number): RelayRequest[];
  waitFor(
    match: RequestMatch,
    phase: "sent" | "answered",
    bound: number,
    opts?: { since?: number; count?: number },
  ): Promise<RelayRequest[]>;
  readonly planted: boolean;
}
