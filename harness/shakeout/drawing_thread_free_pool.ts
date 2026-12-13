// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { formatMilliseconds } from "../library/statistics";
import { slowest } from "../library/frame_sampler";
import { Network } from "../library/request_tracker";
import { sleep } from "../library/step_verdicts";

const POOL_LIMIT = 6;
const run = promisify(execFile);

/** The times and peaks the pool's lines read from the measured run. */
interface PoolTimes {
  requestsBefore: number;
  wallFrom: number;
  demand: number;
  demandOpen: number;
  atPeak: string[];
}

/** Established connections to the daemon's port from processes other than this one (Chromium's, and
 * main's health poll). */
async function connectionsTo(port: string): Promise<number> {
  const out = (
    await run("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:ESTABLISHED", "-Fpn"]).catch(() => ({
      stdout: "",
    }))
  ).stdout;
  let pid = 0;
  let count = 0;
  for (const line of out.split("\n")) {
    if (line.startsWith("p")) pid = Number(line.slice(1));
    else if (line.startsWith("n") && line.endsWith(`->127.0.0.1:${port}`) && pid !== process.pid)
      count++;
  }
  return count;
}

export class PoolWatch {
  peak = 0;
  readonly samples: { at: number; n: number }[] = [];
  private stopped = false;
  private loop: Promise<void> = Promise.resolve();
  start(port: string): void {
    this.loop = (async () => {
      while (!this.stopped) {
        const n = await connectionsTo(port);
        this.samples.push({ at: Date.now(), n });
        this.peak = Math.max(this.peak, n);
        await sleep(500);
      }
    })();
  }
  async stop(): Promise<void> {
    this.stopped = true;
    await this.loop;
  }
}

/** The most connections the page needed at once between `from` and `to` (wall clock): every request
 *  it sent that had not ended, a stream until it closed, and what they were at the peak.
 *  Playwright's events fire before Chromium's queue, so a peak at or under POOL_LIMIT means no
 *  request ever waited for a socket; a peak above it means one may have. */
export function peakDemand(net: Network, from: number, to: number): { peak: number; at: string[] } {
  const edges: [number, number][] = [];
  const inRange = net.tracked.filter((r) => (r.tEnd ?? to) >= from && r.t0 <= to);
  for (const r of inRange) edges.push([Math.max(r.t0, from), 1], [Math.min(r.tEnd ?? to, to), -1]);
  edges.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  let now = 0;
  let peak = 0;
  let peakAt = from;
  for (const [t, delta] of edges) {
    now += delta;
    if (now > peak) {
      peak = now;
      peakAt = t;
    }
  }
  const at = inRange
    .filter((r) => r.t0 <= peakAt && (r.tEnd ?? to) >= peakAt)
    .map((r) => `${r.method} ${r.path.slice(0, 70)} (${r.type})`);
  return { peak, at };
}

/** The pool's lines: what the page needed, what the operating system saw, and what waited. */
export function printPool(sessionId: string, time: PoolTimes, pool: PoolWatch, net: Network): void {
  const api = net.tracked.slice(time.requestsBefore).filter((r) => r.type !== "eventsource");
  const answered = api
    .filter((r) => r.tResponse !== null)
    .map((r) => (r.tResponse as number) - r.t0);
  const waiting = api
    .filter((r) => r.tResponse === null)
    .map(
      (r) =>
        `${r.method} ${r.path} (sent ${Math.round(r.t0 - time.wallFrom)} ms after the baseline began)`,
    );
  console.log(
    `drawing_thread_free: pool: the page needed at most ${time.demandOpen} connections at once from the baseline to the fold and ${time.demand} through the view switch (every request sent and not ended, streams until closed; limit ${POOL_LIMIT}); the operating system showed at most ${pool.peak} established connections to the daemon; ${answered.length} API requests answered during the open and view switch, slowest ${formatMilliseconds(slowest(answered))} ms; ${waiting.length} unanswered at the end${waiting.length ? `: ${waiting.join("; ")}` : ""}`,
  );
  const stream2 = net.tracked.find((r) => r.path.includes(`${sessionId}/events`));
  console.log(
    `drawing_thread_free: pool: pane 2's stream was sent ${stream2 ? Math.round(stream2.t0 - time.wallFrom) : "n/a"} ms after the baseline began and answered ${stream2?.tResponse ? `${stream2.tResponse - stream2.t0} ms` : "never"} later`,
  );
  console.log(
    `drawing_thread_free: pool: in flight at the open phase's peak: ${time.atPeak.join("; ")}`,
  );
}
