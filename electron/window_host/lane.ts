// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A lane of requests to the daemon: one keep-alive agent, the requests admitted to it and waiting
// for it, and the numbers of both.
//
// The queue is the lane's and not the agent's, because Node does not end a request queued in an
// agent when it is aborted: it emits the abort's error only once the agent hands it a socket.

import * as http from "node:http";

export interface LaneStats {
  sockets: number | null;
  admitted: number;
  peakInFlight: number;
  peakQueued: number;
  peakSockets: number;
  queueWaitMs: { p50: number | null; p99: number | null; max: number };
}

const percentile = (sorted: number[], at: number): number | null =>
  sorted.length === 0
    ? null
    : sorted[Math.min(sorted.length - 1, Math.ceil(at * sorted.length) - 1)];

const socketsHeld = (agent: http.Agent): number =>
  [agent.sockets, agent.freeSockets].reduce(
    (sum, byName) => sum + Object.values(byName).reduce((n, list) => n + (list?.length ?? 0), 0),
    0,
  );

export class Lane {
  inFlight = 0;
  readonly waiting: Array<() => void> = [];
  readonly agent: http.Agent;
  private admitted = 0;
  private peakInFlight = 0;
  private peakQueued = 0;
  private peakSockets = 0;
  private maxWaitMs = 0;
  private readonly waits: number[] = [];

  constructor(
    readonly cap: number,
    private readonly sample: boolean,
  ) {
    this.agent = new http.Agent({ keepAlive: true, maxSockets: cap });
  }

  admit(waitMs: number): void {
    this.inFlight += 1;
    this.admitted += 1;
    this.peakInFlight = Math.max(this.peakInFlight, this.inFlight);
    this.maxWaitMs = Math.max(this.maxWaitMs, waitMs);
    if (this.sample) this.waits.push(waitMs);
  }

  noteQueued(): void {
    this.peakQueued = Math.max(this.peakQueued, this.waiting.length);
  }
  noteSockets(): void {
    this.peakSockets = Math.max(this.peakSockets, socketsHeld(this.agent));
  }

  stats(): LaneStats {
    const sorted = [...this.waits].sort((a, b) => a - b);
    return {
      sockets: Number.isFinite(this.cap) ? this.cap : null,
      admitted: this.admitted,
      peakInFlight: this.peakInFlight,
      peakQueued: this.peakQueued,
      peakSockets: this.peakSockets,
      queueWaitMs: {
        p50: percentile(sorted, 0.5),
        p99: percentile(sorted, 0.99),
        max: this.maxWaitMs,
      },
    };
  }
}
