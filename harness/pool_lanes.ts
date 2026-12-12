// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// harness/pool_lanes.ts — the test of the window host's two request lanes and its pool measurements
// (sprint 675).
//
// A Node script, no Electron, no daemon: a stub server on a Unix socket answers `/short` at once,
// holds `/held` until it is released, and streams `/stream`. It drives
// electron/window_host/requests.ts and checks:
//   1. held requests and open streams cannot starve short ones: with the short lane at 4 sockets,
//      40 held requests and 40 open streams in flight, a burst of 100 short requests all answer 200
//      and none waits over 50 ms for a socket;
//   2. the check can fail: the same load with the held requests forced onto the short lane (`held:
//      false`) leaves the short requests waiting behind them (the test sees the starvation it rules
//      out);
//   3. a request's lane follows its deadline (no deadline: held) and an explicit `held` overrides
//      it;
//   4. `HELD_FROM_DEADLINE_MS` equals the host's `NO_DEADLINE_MS`;
//   5. the pool's measurements read what happened: peaks per lane, streams, no refusal, no retry;
//      and the stats file the measurement reads is written when `SUBSTRATE_POOL_STATS_DIR` names a
//      folder.
// Exit 0: every check held. Exit 1: a check failed. Exit 2: the run itself failed.

import { existsSync, readFileSync, readdirSync } from "node:fs";
import * as http from "node:http";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { NO_DEADLINE_MS } from "../electron/window_host/main";
import {
  DaemonRequests,
  HELD_FROM_DEADLINE_MS,
  POOL_STATS_WRITE_MS,
  type PoolStats,
} from "../electron/window_host/requests";
import { scratchDir } from "./library/scratch_folders";

let failures = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
}

const SHORT_SOCKETS = 4;
const HELD = 40;
const STREAMS = 40;
const BURST = 100;
const BOUND_MS = 50;

/** The stub daemon: `/short` answers 200 at once, `/held` waits for `release()`, `/stream` sends a
 * comment then holds. */
function stub(socket: string): { server: http.Server; release: () => void; held: () => number } {
  const waiting = new Set<http.ServerResponse>();
  const server = http.createServer((req, res) => {
    if (req.url === "/held") {
      waiting.add(res);
      res.on("close", () => waiting.delete(res));
      return;
    }
    if (req.url === "/stream") {
      res.writeHead(200, { "Content-Type": "text/event-stream", Connection: "close" });
      res.write(": open\n\n");
      res.on("close", () => undefined);
      return;
    }
    res.writeHead(200, { "Content-Length": "2" });
    res.end("ok");
  });
  server.listen(socket);
  return {
    server,
    release: () => {
      for (const res of waiting) res.end("ok");
    },
    held: () => waiting.size,
  };
}

interface Burst {
  answered: number;
  maxQueuedMs: number;
}
async function shortBurst(requests: DaemonRequests, count: number): Promise<Burst> {
  const results = await Promise.all(
    Array.from({ length: count }, () => requests.request({ path: "/short", deadlineMs: 10_000 })),
  );
  let answered = 0;
  let maxQueuedMs = 0;
  for (const result of results) {
    if (result.kind !== "response" || result.status !== 200) continue;
    answered += 1;
    maxQueuedMs = Math.max(maxQueuedMs, result.queuedMs);
  }
  return { answered, maxQueuedMs };
}

/** Holds `held` requests (as the lane's default says, or forced by `forceHeld`) and `streams`
 * streams open, then runs the burst. */
async function underLoad(
  socket: string,
  statsDir: string | undefined,
  forceHeld: boolean | undefined,
  burstTimeoutMs: number,
): Promise<{ burst: Burst | "timed out"; stats: PoolStats; requests: DaemonRequests }> {
  const requests = new DaemonRequests({ socketPath: socket, maxSockets: SHORT_SOCKETS, statsDir });
  const heldPromises = Array.from({ length: HELD }, () =>
    requests.request({ path: "/held", deadlineMs: HELD_FROM_DEADLINE_MS, held: forceHeld }),
  );
  void heldPromises;
  let opened = 0;
  for (let i = 0; i < STREAMS; i++) {
    requests.openStream({
      path: "/stream",
      openDeadlineMs: 10_000,
      handlers: {
        onOpen: () => {
          opened += 1;
        },
        onEnvelope: () => undefined,
        onEnd: () => undefined,
      },
    });
  }
  for (let tick = 0; tick < 100 && opened < STREAMS; tick++) await sleep(20);
  await sleep(100);
  const burst = await Promise.race([
    shortBurst(requests, BURST),
    sleep(burstTimeoutMs).then(() => "timed out" as const),
  ]);
  return { burst, stats: requests.poolStats(), requests };
}

/** What a burst did, as a check reads it: how many answered and the longest wait; a burst that
 * never finished answered none. */
const outcome = (burst: Burst | "timed out"): Burst =>
  burst === "timed out" ? { answered: 0, maxQueuedMs: Infinity } : burst;
const shown = (burst: Burst): string =>
  `${burst.answered} answered, longest wait ${burst.maxQueuedMs.toFixed(2)} ms`;

type Load = Awaited<ReturnType<typeof underLoad>>;

/** 1: held requests and streams in flight, short requests answered at once. */
function burstChecks(split: Load, heldAtStub: number): void {
  const burst = outcome(split.burst);
  const { held } = split.stats;
  check(
    `a burst of ${BURST} short requests beside ${HELD} held requests and ${STREAMS} streams: all answer 200`,
    burst.answered === BURST,
    shown(burst),
  );
  check(
    `...and none waits over ${BOUND_MS} ms for a socket`,
    burst.answered === BURST && burst.maxQueuedMs <= BOUND_MS,
    shown(burst),
  );
  check(
    `the held requests are in flight, none waiting (no cap on the held lane)`,
    heldAtStub === HELD &&
      held.peakInFlight === HELD &&
      held.peakQueued === 0 &&
      held.sockets === null,
    `${heldAtStub} at the stub, held lane peak ${held.peakInFlight}, queued ${held.peakQueued}`,
  );
}

/** 5: what the pool's measurements say of that load. */
function statsChecks(stats: PoolStats): void {
  const { short, streams } = stats;
  check(
    `the short lane's peak is within its ${SHORT_SOCKETS} sockets and its sockets count is its cap`,
    short.peakInFlight === SHORT_SOCKETS &&
      short.sockets === SHORT_SOCKETS &&
      short.peakSockets <= SHORT_SOCKETS,
    `peak in flight ${short.peakInFlight}, peak sockets ${short.peakSockets}`,
  );
  check(
    `the short lane queued the rest of the burst, and says how long each waited`,
    short.peakQueued === BURST - SHORT_SOCKETS &&
      short.queueWaitMs.p99 !== null &&
      short.admitted === BURST,
    `peak queued ${short.peakQueued}, admitted ${short.admitted}, p99 ${short.queueWaitMs.p99?.toFixed(2)} ms`,
  );
  check(
    `streams are counted apart from both lanes`,
    streams.peakOpen === STREAMS && streams.open === STREAMS && short.peakInFlight <= SHORT_SOCKETS,
    `${streams.open} open, peak ${streams.peakOpen}`,
  );
  check(
    `no connect was refused and none retried`,
    stats.refusedConnects + stats.retries + stats.resetRetries === 0,
    JSON.stringify({
      refused: stats.refusedConnects,
      retries: stats.retries,
      resets: stats.resetRetries,
    }),
  );
}

/** 5: the file the measuring tool reads. */
function fileCheck(written: PoolStats | null): void {
  const ok =
    written?.pid === process.pid &&
    written.held.peakInFlight === HELD &&
    written.streams.peakOpen === STREAMS &&
    written.short.admitted === BURST;
  check(
    `SUBSTRATE_POOL_STATS_DIR: the host writes host-<pid>.json with the pool's measurements`,
    ok,
    written
      ? `pid ${written.pid}, held peak ${written.held.peakInFlight}, streams peak ${written.streams.peakOpen}, short admitted ${written.short.admitted}`
      : "no host-<pid>.json",
  );
}

async function splitLanes(
  daemon: { held: () => number; release: () => void },
  socket: string,
  statsDir: string,
): Promise<void> {
  const split = await underLoad(socket, statsDir, undefined, 20_000);
  burstChecks(split, daemon.held());
  statsChecks(split.stats);
  await sleep(POOL_STATS_WRITE_MS * 3);
  fileCheck(readStats(statsDir));
  daemon.release();
  await sleep(100);
  split.requests.destroy();
}

/** The one `host-<pid>.json` in `dir`, or null. */
function readStats(dir: string): PoolStats | null {
  const files = existsSync(dir)
    ? readdirSync(dir).filter((name) => name.startsWith("host-") && name.endsWith(".json"))
    : [];
  return files.length === 1
    ? (JSON.parse(readFileSync(join(dir, files[0]), "utf8")) as PoolStats)
    : null;
}

/** 2: the same load with the held requests on the short lane: the test must see the starvation. */
async function sharedLane(daemon: { release: () => void }, socket: string): Promise<void> {
  const shared = await underLoad(socket, undefined, false, 1_500);
  const burst = outcome(shared.burst);
  check(
    `control: with the held requests on the short lane's ${SHORT_SOCKETS} sockets, the short burst is starved`,
    burst.answered < BURST || burst.maxQueuedMs > BOUND_MS,
    shared.burst === "timed out" ? "no short request answered in 1.5 s" : shown(burst),
  );
  daemon.release();
  await sleep(100);
  shared.requests.destroy();
}

/** 3 and 4: which lane a request takes, and the deadline that means "none". */
async function laneChoice(daemon: { release: () => void }, socket: string): Promise<void> {
  const probe = new DaemonRequests({ socketPath: socket, maxSockets: SHORT_SOCKETS });
  void probe.request({ path: "/held", deadlineMs: 10_000 });
  void probe.request({ path: "/held", deadlineMs: HELD_FROM_DEADLINE_MS });
  void probe.request({ path: "/held", deadlineMs: HELD_FROM_DEADLINE_MS, held: false });
  void probe.request({ path: "/held", deadlineMs: 10_000, held: true });
  await sleep(100);
  const lanes = probe.poolStats();
  check(
    `a request's lane: a deadline short of "none" is short, "none" is held, an explicit \`held\` wins`,
    lanes.short.peakInFlight === 2 && lanes.held.peakInFlight === 2,
    `short ${lanes.short.peakInFlight}, held ${lanes.held.peakInFlight}`,
  );
  check(
    `HELD_FROM_DEADLINE_MS equals the host's NO_DEADLINE_MS`,
    HELD_FROM_DEADLINE_MS === NO_DEADLINE_MS,
    `${HELD_FROM_DEADLINE_MS} and ${NO_DEADLINE_MS}`,
  );
  daemon.release();
  await sleep(100);
  probe.destroy();
}

async function main(): Promise<void> {
  const dir = scratchDir("pool-lanes");
  const socket = join(dir, "s.sock");
  const daemon = stub(socket);
  await new Promise<void>((resolve) => daemon.server.once("listening", () => resolve()));
  try {
    await splitLanes(daemon, socket, join(dir, "stats"));
    await sharedLane(daemon, socket);
    await laneChoice(daemon, socket);
  } finally {
    daemon.release();
    daemon.server.closeAllConnections();
    daemon.server.close();
  }
  console.log(failures === 0 ? "pool_lanes: ok" : `pool_lanes: ${failures} check(s) failed`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(`pool_lanes: the run failed — ${(err as Error).stack ?? err}`);
  process.exit(2);
});
