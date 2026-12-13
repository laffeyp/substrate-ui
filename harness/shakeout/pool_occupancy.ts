// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { chromiumConnections } from "../library/process_lookup";
import { Network, isTurnPost, type Tracked } from "../library/request_tracker";

/** The most requests of one list held open at once, each from its send to its answer (or to now).
 */
export function mostAtOnce(entries: Tracked[]): number {
  const now = Date.now();
  const edges = entries
    .flatMap(
      (entry) =>
        [
          [entry.t0, 1],
          [entry.tResponse ?? entry.tEnd ?? now, -1],
        ] as [number, number][],
    )
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let open = 0;
  let peak = 0;
  for (const [, delta] of edges) {
    open += delta;
    peak = Math.max(peak, open);
  }
  return peak;
}

/** The pool of six, as the window sees it and as the operating system does. */
export class PoolOccupancy {
  port = "";
  readonly log: string[] = [];
  peak = 0;

  constructor(
    private readonly net: Network,
    private readonly gate: string,
  ) {}

  record(label: string): void {
    const open = this.net.streamsOpen(1).length;
    const waitingStreams = this.net
      .pendingNow(1)
      .filter((entry) => entry.type === "eventsource").length;
    const held = this.net.heldTurns(1).length;
    const other = this.net
      .pendingNow(1)
      .filter((entry) => entry.type !== "eventsource" && !isTurnPost(entry)).length;
    const connections = chromiumConnections(this.port);
    this.peak = Math.max(this.peak, connections);
    const line = `${label}: ${open} streams open, ${waitingStreams} waiting for a connection, ${held} turn POST(s) held, ${other} other request(s) pending; Chromium holds ${connections} connection(s) to the daemon (the pool is six)`;
    this.log.push(line);
    console.log(`${this.gate}: pool — ${line}`);
  }
}
