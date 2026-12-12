// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

//   D. the pool: a Worker that runs out of memory answers null, ends alone and leaves the host
//   standing; the cold and the warm cost of a search (one Worker a
//      job, against a Worker kept for the next); a body of 7 MB through a Worker.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { SearchWorkers, runSearchJob, type SearchJob } from "../electron/service_host/search";
import { scratchDir } from "./library/scratch_folders";
import { NO_MATCH } from "./service_host_thread";

let failures = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail === "" ? "" : ` — ${detail}`}`);
}

/** What a search with no match answers. */

const median = (values: number[]): number =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

function plainJob(root: string, query: string, body?: string): SearchJob {
  return {
    kind: "search",
    base: root,
    query: new Map(new URLSearchParams(query)),
    body,
    session: "s_stall",
  };
}

/** D1. A Worker that runs out of memory answers null and ends alone. The entry is a script that
 * fills its heap; the limit is 64 MB. */
async function caseMemory(): Promise<void> {
  const entry = join(scratchDir("search-stall-oom-"), "oom_worker.cjs");
  writeFileSync(
    entry,
    "const { parentPort } = require('node:worker_threads'); parentPort.on('message', () => { const hold = []; for (;;) hold.push(new Array(100000).fill(1)); });\n",
  );
  const pool = new SearchWorkers({ entry, memoryMb: 64 });
  const began = performance.now();
  const done = await pool.run(plainJob("/", "q=x"), new AbortController().signal);
  await sleep(100);
  const stats = pool.stats();
  check(
    "D: a Worker that reaches its 64 MB limit answers null, ends alone and leaves the host standing",
    done === null && stats.exited === 1 && stats.busy === 0 && stats.idle === 0,
    `${JSON.stringify(stats)} after ${(performance.now() - began).toFixed(0)} ms`,
  );
  const sound = await new SearchWorkers().run(
    plainJob(scratchDir("search-stall-ok-"), "q=x"),
    new AbortController().signal,
  );
  check(
    "D: a pool with the real entry answers after that",
    sound !== null && sound.body === NO_MATCH,
    sound === null ? "null" : sound.body,
  );
}

/** D2. What one Worker a job costs against a Worker kept for the next, on a workspace of 200 small
 * files. */
async function caseColdAndWarm(): Promise<void> {
  const base = scratchDir("search-stall-cost-");
  mkdirSync(join(base, "ws"), { recursive: true });
  for (let at = 0; at < 200; at += 1)
    writeFileSync(join(base, "ws", `f${at}.txt`), `line ${at}\nneedle ${at}\n`);
  const job = plainJob(join(base, "ws"), "q=needle");
  const roundTrip = async (pool: SearchWorkers): Promise<number> => {
    const began = performance.now();
    const done = await pool.run(job, new AbortController().signal);
    if (done === null) throw new Error("the search was not answered");
    return performance.now() - began;
  };
  const cold = new SearchWorkers({ maxIdle: 0 });
  const coldTimes: number[] = [];
  for (let at = 0; at < 15; at += 1) coldTimes.push(await roundTrip(cold));
  const warm = new SearchWorkers({ maxIdle: 1 });
  const warmTimes: number[] = [];
  for (let at = 0; at < 15; at += 1) warmTimes.push(await roundTrip(warm));
  const [coldMs, warmMs] = [median(coldTimes), median(warmTimes)];
  console.log(
    `  D: a search of 200 files, median of 15: a Worker each job ${coldMs.toFixed(1)} ms (first ${coldTimes[0].toFixed(1)}), a Worker kept ${warmMs.toFixed(1)} ms (first ${warmTimes[0].toFixed(1)}); spawned ${cold.stats().spawned} and ${warm.stats().spawned}`,
  );
  check(
    "D: a Worker kept for the next job is faster than a new one a job, and 15 jobs spawn one",
    warmMs < coldMs && warm.stats().spawned === 1 && cold.stats().spawned === 15,
    `${warmMs.toFixed(1)} against ${coldMs.toFixed(1)} ms`,
  );
  warm.close();
}

/** D3. A body of 7 MB through a Worker: the clone of the string is the cost the thread boundary
 * adds. */
async function caseLargeBody(): Promise<void> {
  const base = scratchDir("search-stall-body-");
  mkdirSync(join(base, "ws"), { recursive: true });
  writeFileSync(join(base, "ws", "a.txt"), "needle\n");
  writeFileSync(join(base, "ws", "big.txt"), "the editor's buffer replaces this file\n");
  const big = Array.from(
    { length: 135_000 },
    (_, at) => `row ${at} ${at % 7 === 0 ? "needle" : "hay"} ${"x".repeat(40)}`,
  ).join("\n");
  const body = JSON.stringify({ q: "zz_unique", buffers: { "big.txt": `${big}\nzz_unique\n` } });
  const job = { ...plainJob(join(base, "ws"), ""), body };
  const pool = new SearchWorkers();
  await pool.run(plainJob(join(base, "ws"), "q=needle"), new AbortController().signal);
  const began = performance.now();
  const viaWorker = await pool.run(job, new AbortController().signal);
  const workerMs = performance.now() - began;
  const inLoopBegan = performance.now();
  const inLoop = await runSearchJob(job, new AbortController().signal);
  const loopMs = performance.now() - inLoopBegan;
  console.log(
    `  D: a ${(Buffer.byteLength(body) / 1e6).toFixed(1)} MB body: ${workerMs.toFixed(0)} ms through a warm Worker, ${loopMs.toFixed(0)} ms on this thread`,
  );
  check(
    "D: the 7 MB body is answered through a Worker with the answer the same job gives on one thread",
    viaWorker !== null &&
      inLoop !== null &&
      viaWorker.body === inLoop.body &&
      viaWorker.body.includes("big.txt"),
    viaWorker === null ? "null" : viaWorker.body.slice(0, 100),
  );
  pool.close();
}

async function main(): Promise<number> {
  await caseMemory();
  await caseColdAndWarm();
  await caseLargeBody();
  console.log(
    failures === 0 ? "search_worker_pool: ok" : `search_worker_pool: ${failures} check(s) FAILED`,
  );
  return failures === 0 ? 0 : 1;
}

main()
  .then((code) => {
    process.exit(code);
  })
  .catch((err: unknown) => {
    console.error(
      `search_worker_pool: FAIL (no verdict) — ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
    );
    process.exit(2);
  });
