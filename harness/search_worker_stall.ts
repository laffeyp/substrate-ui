// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// harness/search_worker_stall.ts — a search cannot stall the service host (sprint 718, connection refactor stage 5).
//
// The service host's event loop serves every window's watch, read, listing and diff. A search whose pattern backtracks without end (`(a+)+$` over a long run
// of `a`) holds the thread it runs on, and the per-slice pacer cannot interrupt one match. Sprint 718 runs each search and replace in a `worker_threads` Worker
// (electron/service_host/search.ts `SearchWorkers`, entry search_worker.ts), so the loop stays free and a cancel or a deadline ends the Worker.
//
// A Node script, no Electron and no daemon. The service host is a thread of its own that this script starts (`host()` below: a real `FileService` with two links,
// one for each of two windows), so a search on that thread's loop freezes the host and not the script that measures it. The cases:
//   A. a pathological search that ends after about two seconds, in window 1; while it runs, window 2's watch reports a change and its file read answers
//      (each under 500 ms), and a normal search of window 2 answers; window 1's own answer is the one a search with no match gives.
//   B. a pathological search that never ends, in window 1: the same probes from window 2, a normal search of window 2 (a second Worker beside the busy
//      one), then window 1's cancel: no answer for it, the Worker's thread gone within 100 ms of the cancel (the pool's `terminate()` to `exit`, and the
//      time this script waits to see it), and a normal search of window 1 afterwards.
//   C. the same search through the window host's own routing (`routedDaemon`, a stub daemon that serves only the session's manifest): a request with a
//      deadline of 800 ms ends as a timeout and the Worker's thread is gone within 100 ms of it; the daemon was asked for no search.
//   D. the pool: a Worker that runs out of memory answers null, ends alone and leaves the host standing; the cold and the warm cost of a search (one Worker a
//      job, against a Worker kept for the next); a body of 7 MB through a Worker.
//
// SEARCH_STALL_PLANT=loop puts the search back on the host's loop (`runSearchJob` as the host's runner): cases A and B must then fail (window 2's probes wait
// out the search), and the script exits 1. Exit 0: every check held. Exit 1: a check failed. Exit 2: the run itself failed.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MessageChannel, Worker, isMainThread, parentPort, workerData, type MessagePort } from "node:worker_threads";
import { setTimeout as sleep } from "node:timers/promises";
import { FileService } from "../electron/service_host/files";
import { SearchWorkers, runSearchJob, searchWorkers, type SearchJob, type SearchWorkerStats } from "../electron/service_host/search";
import { ServiceLink, routedDaemon, type DaemonLike, type HostPort } from "../electron/window_host/main";
import type { RequestResult, RequestSpec } from "../electron/window_host/requests";
import { scratchDir } from "./shakeout/lib/scratch";

const PLANTED = process.env.SEARCH_STALL_PLANT === "loop";
/** What the card asks of window 2 while window 1's search runs, and of a cancel. */
const PROBE_BOUND_MS = 500;
const THREAD_GONE_MS = 100;

// ── the service host, a thread of this script ─────────────────────────────────────────────────────

interface HostData { mode: "worker" | "loop"; links: MessagePort[]; control: MessagePort }

/** A Node `MessagePort` as the structural port the host code uses. */
function hostEnd(port: MessagePort): HostPort {
  const end: HostPort = {
    on(event: "message" | "close", listener: ((ev: { data: unknown }) => void) & (() => void)) {
      if (event === "message") port.on("message", (data: unknown) => { listener({ data }); });
      else port.on("close", () => { listener(); });
      return end;
    },
    postMessage: (message: unknown) => { port.postMessage(message); },
    start: () => { port.start(); },
    close: () => { port.close(); },
  };
  return end;
}

/** The host thread: a `FileService` with a link for each window, and a control port that answers the pool's stats. */
function host(): void {
  const data = workerData as HostData;
  const service = new FileService({ ...(data.mode === "loop" ? { searchRunner: runSearchJob } : {}) });
  data.links.forEach((port, index) => { service.attachHostLink(index + 1, hostEnd(port)); });
  data.control.on("message", (message: { op?: string }) => {
    if (message.op === "stats") data.control.postMessage({ op: "stats", stats: searchWorkers.stats() });
  });
  data.control.postMessage({ op: "ready" });
}

// ── this script's end of it ───────────────────────────────────────────────────────────────────────

let failures = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail === "" ? "" : ` — ${detail}`}`);
}

interface ServiceMessage { id?: string; ev?: string; status?: number; bytes?: ArrayBuffer; [key: string]: unknown }

/** One window's end of its link to the host thread. */
class WindowLink {
  private next = 0;
  private readonly heard: ServiceMessage[] = [];
  private readonly waiters = new Set<(message: ServiceMessage) => void>();

  constructor(readonly port: MessagePort) {
    port.on("message", (message: ServiceMessage) => {
      this.heard.push(message);
      for (const waiter of [...this.waiters]) waiter(message);
    });
    port.start();
  }

  newId(): string { this.next += 1; return `w${this.next}`; }

  /** Every message heard for `id` so far. */
  messagesFor(id: string): ServiceMessage[] { return this.heard.filter((message) => message.id === id); }

  /** Waits for a message of `id` that `done` accepts; null after `boundMs`. */
  waitFor(id: string, done: (message: ServiceMessage) => boolean, boundMs: number): Promise<ServiceMessage | null> {
    return new Promise((resolve) => {
      const found = this.heard.find((message) => message.id === id && done(message));
      if (found !== undefined) { resolve(found); return; }
      const timer = setTimeout(() => { this.waiters.delete(waiter); resolve(null); }, boundMs);
      const waiter = (message: ServiceMessage): void => {
        if (message.id !== id || !done(message)) return;
        clearTimeout(timer);
        this.waiters.delete(waiter);
        resolve(message);
      };
      this.waiters.add(waiter);
    });
  }

  /** A read posted as the window host posts it; how long the answer took, and what it was (null when none came in `boundMs`). */
  async read(route: string, root: string, query: string, body: string | undefined, boundMs: number): Promise<{ ms: number; status: number; text: string; id: string } | null> {
    const id = this.newId();
    const began = performance.now();
    this.port.postMessage({ op: "read", id, route, session: "s_stall", root, query, ...(body === undefined ? {} : { body }) });
    const answer = await this.waitFor(id, (message) => message.ev === "answer" || message.ev === "refused", boundMs);
    if (answer === null) return null;
    const ms = performance.now() - began;
    return { ms, id, status: answer.ev === "answer" ? (answer.status ?? 0) : 0, text: answer.bytes === undefined ? "" : Buffer.from(answer.bytes).toString("utf8") };
  }

  /** Starts a read and returns its id without waiting. */
  start(route: string, root: string, query: string, body?: string): string {
    const id = this.newId();
    this.port.postMessage({ op: "read", id, route, session: "s_stall", root, query, ...(body === undefined ? {} : { body }) });
    return id;
  }

  cancel(id: string): void { this.port.postMessage({ op: "cancel", id }); }
}

interface Host { worker: Worker; windows: [WindowLink, WindowLink]; routedPort: MessagePort; control: MessagePort; stats(): Promise<SearchWorkerStats | null>; stop(): Promise<void> }

/** Starts a host thread with two window links and a third (`routedPort`, the window host's own end for case C). */
async function startHost(): Promise<Host> {
  const [one, two, three, control] = [new MessageChannel(), new MessageChannel(), new MessageChannel(), new MessageChannel()];
  const data: HostData = { mode: PLANTED ? "loop" : "worker", links: [one.port2, two.port2, three.port2], control: control.port2 };
  const worker = new Worker(__filename, { workerData: data, transferList: [one.port2, two.port2, three.port2, control.port2] });
  const failed = new Promise<never>((_resolve, reject) => { worker.once("error", reject); });
  control.port1.start();
  await Promise.race([new Promise<void>((resolve) => { control.port1.once("message", () => { resolve(); }); }), failed]);
  const stats = (): Promise<SearchWorkerStats | null> => new Promise((resolve) => {
    const timer = setTimeout(() => { control.port1.off("message", onStats); resolve(null); }, 1000);
    const onStats = (message: { op?: string; stats?: SearchWorkerStats }): void => {
      if (message.op !== "stats") return;
      clearTimeout(timer);
      control.port1.off("message", onStats);
      resolve(message.stats ?? null);
    };
    control.port1.on("message", onStats);
    control.port1.postMessage({ op: "stats" });
  });
  const stop = async (): Promise<void> => { await worker.terminate(); };
  return { worker, windows: [new WindowLink(one.port1), new WindowLink(two.port1)], routedPort: three.port1, control: control.port1, stats, stop };
}

// ── the fixtures ──────────────────────────────────────────────────────────────────────────────────

/** A line whose match of `(a+)+$` takes about 2^n steps: a run of `a` and a `b` the `$` cannot take. */
const bombLine = (runLength: number): string => `${"a".repeat(runLength)}b\n`;

/** Time of the pattern on a run of `runLength`, in this thread. */
function timedMatch(runLength: number): number {
  const began = performance.now();
  /(a+)+$/su.exec(bombLine(runLength));
  return performance.now() - began;
}

/** The run length at which one match takes about `targetMs`: each more `a` doubles the work. */
function runFor(targetMs: number): number {
  let runLength = 18;
  let ms = timedMatch(runLength);
  while (ms < 50 && runLength < 40) { runLength += 1; ms = timedMatch(runLength); }
  return runLength + Math.round(Math.log2(targetMs / Math.max(ms, 1)));
}

interface Workspaces { searched: string; other: string }

/** Window 1's workspace holds the line the search backtracks on; window 2's holds files to read and a word to search for. */
function workspaces(runLength: number): Workspaces {
  const base = scratchDir("search-stall-");
  const searched = join(base, "searched");
  const other = join(base, "other");
  mkdirSync(join(searched, "src"), { recursive: true });
  mkdirSync(join(other, "src"), { recursive: true });
  writeFileSync(join(searched, "bomb.txt"), bombLine(runLength));
  writeFileSync(join(searched, "src", "plain.txt"), "nothing to find here\n");
  for (const name of ["one.txt", "two.txt", "src/three.txt"]) writeFileSync(join(other, name), `a file of window 2: needle in ${name}\n`);
  return { searched, other };
}

const BOMB_QUERY = `q=${encodeURIComponent("(a+)+$")}&regex=1`;
/** What a search with no match answers. */
const NO_MATCH = '{"names":[],"files":[],"lines":0,"matches":0,"truncated":false,"buffers":0,"unreadable":0}';

// ── window 2's probes ─────────────────────────────────────────────────────────────────────────────

interface Probe { readMs: number[]; searchMs: number | null; searchFiles: number; watchMs: number | null }

/** Opens window 2's watch on its workspace and waits for the ready event. Returns the watch's id. */
async function openWatch(link: WindowLink, root: string): Promise<string> {
  const id = link.newId();
  link.port.postMessage({ op: "watch", id, session: "s_stall", root });
  const ready = await link.waitFor(id, (message) => message.ev === "bytes" && Buffer.from(message.bytes ?? new ArrayBuffer(0)).toString("utf8").startsWith("event: ready"), 5000);
  if (ready === null) throw new Error("window 2's watch never sent its ready event");
  return id;
}

/** Waits for the watch's frame that names `file`; how long after `since`. */
async function changeSeen(link: WindowLink, id: string, file: string, since: number, boundMs: number): Promise<number | null> {
  const message = await link.waitFor(id, (candidate) => candidate.ev === "bytes" && Buffer.from(candidate.bytes ?? new ArrayBuffer(0)).toString("utf8").includes(`"path":"${file}"`), boundMs);
  return message === null ? null : performance.now() - since;
}

/** While window 1's search runs: window 2 writes a file and waits for its watch to say so, reads a file five times, and searches its own workspace. */
async function probeWindow2(link: WindowLink, root: string, watchId: string, boundMs: number): Promise<Probe> {
  const wrote = performance.now();
  writeFileSync(join(root, "changed.txt"), `changed at ${wrote}\n`);
  const [watchMs, reads, search] = await Promise.all([
    changeSeen(link, watchId, "changed.txt", wrote, boundMs),
    (async () => {
      const times: number[] = [];
      for (let at = 0; at < 5; at += 1) times.push((await link.read("file", root, "path=one.txt", undefined, boundMs))?.ms ?? boundMs);
      return times;
    })(),
    link.read("search", root, "q=needle", undefined, boundMs),
  ]);
  return { readMs: reads, searchMs: search?.ms ?? null, searchFiles: search === null ? -1 : (JSON.parse(search.text) as { files: unknown[] }).files.length, watchMs };
}

const worst = (times: number[]): number => Math.max(...times);

function checkProbe(label: string, probe: Probe): void {
  check(`${label}: window 2's watch reports its change in under ${PROBE_BOUND_MS} ms`, probe.watchMs !== null && probe.watchMs < PROBE_BOUND_MS, `${probe.watchMs === null ? "no frame" : `${probe.watchMs.toFixed(0)} ms`}`);
  check(`${label}: window 2's file read answers in under ${PROBE_BOUND_MS} ms, five times`, worst(probe.readMs) < PROBE_BOUND_MS, `slowest ${worst(probe.readMs).toFixed(0)} ms of [${probe.readMs.map((ms) => ms.toFixed(0)).join(", ")}]`);
  check(`${label}: window 2's own search answers in under ${PROBE_BOUND_MS} ms and finds its three files`, probe.searchMs !== null && probe.searchMs < PROBE_BOUND_MS && probe.searchFiles === 3, `${probe.searchMs === null ? "no answer" : `${probe.searchMs.toFixed(0)} ms`}, ${probe.searchFiles} file(s)`);
}

// ── the cases ─────────────────────────────────────────────────────────────────────────────────────

/** A. A search that ends after about two seconds. Returns window 2's slowest read, for the table at the end. */
async function caseBounded(runLength: number): Promise<number> {
  const rooms = workspaces(runLength);
  const hostThread = await startHost();
  try {
    const [one, two] = hostThread.windows;
    const watchId = await openWatch(two, rooms.other);
    const began = performance.now();
    const searchId = one.start("search", rooms.searched, BOMB_QUERY);
    await sleep(150);
    const probe = await probeWindow2(two, rooms.other, watchId, 8000);
    checkProbe("A, a search of about two seconds", probe);
    const answer = await one.waitFor(searchId, (message) => message.ev === "answer" || message.ev === "refused", 30_000);
    const took = performance.now() - began;
    const text = answer?.bytes === undefined ? "" : Buffer.from(answer.bytes).toString("utf8");
    check("A: window 1's search ran long enough to be a stall (the control)", took > 1000, `${took.toFixed(0)} ms`);
    check("A: window 1's search is answered, with the answer of a search that finds nothing", answer?.ev === "answer" && text === NO_MATCH, text.slice(0, 120));
    console.log(`  A: window 2, slowest file read ${worst(probe.readMs).toFixed(0)} ms, watch ${probe.watchMs?.toFixed(0) ?? "none"} ms, search ${probe.searchMs?.toFixed(0) ?? "none"} ms, while window 1's search ran ${took.toFixed(0)} ms`);
    return worst(probe.readMs);
  } finally { await hostThread.stop(); }
}

/** Polls the pool until a cancelled Worker's exit is counted; the wait from `since`, or null. */
async function threadGoneAfter(hostThread: Host, since: number, boundMs: number): Promise<{ waitedMs: number; killExitMs: number } | null> {
  while (performance.now() - since < boundMs) {
    const stats = await hostThread.stats();
    if (stats !== null && stats.killExitMs.length > 0) return { waitedMs: performance.now() - since, killExitMs: stats.killExitMs[0] };
    await sleep(2);
  }
  return null;
}

/** B, after the probes: window 1 cancels. Its Worker's thread is gone within 100 ms, nothing is answered, and the next search runs. */
async function checkCancel(hostThread: Host, one: WindowLink, searchId: string, root: string): Promise<void> {
  const cancelledAt = performance.now();
  one.cancel(searchId);
  const gone = await threadGoneAfter(hostThread, cancelledAt, 2000);
  check(`B: window 1's cancel ends the Worker's thread within ${THREAD_GONE_MS} ms (the pool's terminate to exit)`, gone !== null && gone.killExitMs < THREAD_GONE_MS, gone === null ? "no exit seen" : `${gone.killExitMs.toFixed(1)} ms`);
  check(`B: and this script saw it gone within ${THREAD_GONE_MS} ms of posting the cancel`, gone !== null && gone.waitedMs < THREAD_GONE_MS, gone === null ? "no exit seen" : `${gone.waitedMs.toFixed(1)} ms`);
  await sleep(300);
  check("B: the cancelled search answered nothing", one.messagesFor(searchId).length === 0, JSON.stringify(one.messagesFor(searchId).map((message) => message.ev)));
  const after = await hostThread.stats();
  check("B: no Worker is busy and the cancelled one is counted", after !== null && after.busy === 0 && after.killed === 1, JSON.stringify(after));
  const again = await one.read("search", root, "q=nothing", undefined, 5000);
  check("B: window 1's next search is answered", again !== null && again.status === 200, again === null ? "no answer" : `${again.ms.toFixed(0)} ms`);
}

/** B. A search that never ends, then its cancel. */
async function caseUnbounded(): Promise<void> {
  const rooms = workspaces(70);
  const hostThread = await startHost();
  try {
    const [one, two] = hostThread.windows;
    const watchId = await openWatch(two, rooms.other);
    const searchId = one.start("search", rooms.searched, BOMB_QUERY);
    await sleep(300);
    if (!PLANTED) {
      const busy = await hostThread.stats();
      check("B: the pool holds one busy Worker, mid-match, 300 ms in", busy !== null && busy.busy === 1 && busy.spawned === 1, JSON.stringify(busy));
    }
    const probe = await probeWindow2(two, rooms.other, watchId, 3000);
    checkProbe("B, a search that never ends", probe);
    console.log(`  B: window 2, slowest file read ${worst(probe.readMs).toFixed(0)} ms, watch ${probe.watchMs?.toFixed(0) ?? "none"} ms, search ${probe.searchMs?.toFixed(0) ?? "none"} ms, while window 1 searches without end`);
    if (!PLANTED) await checkCancel(hostThread, one, searchId, rooms.searched);
  } finally { await hostThread.stop(); }
}

/** A window host's stub daemon: the session's manifest names the workspace; any other request is recorded as one the daemon was asked. */
function stubDaemon(workspace: string, asked: string[]): DaemonLike {
  const manifest: RequestResult = { kind: "response", status: 200, statusText: "OK", headers: {}, body: Buffer.from(JSON.stringify({ workspace })), retries: 0, queuedMs: 0, reusedSocket: false };
  return {
    request: (spec: RequestSpec): Promise<RequestResult> => {
      if (spec.path === "/api/session/s_stall") return Promise.resolve(manifest);
      asked.push(spec.path);
      return Promise.resolve({ kind: "failed", code: "stub", message: "the daemon was asked", retries: 0 });
    },
    openStream: () => { throw new Error("the stub daemon opens no stream"); },
  };
}

/** C. The request's deadline, through the window host's routing. */
async function caseDeadline(): Promise<void> {
  const rooms = workspaces(70);
  const hostThread = await startHost();
  try {
    const asked: string[] = [];
    const link = new ServiceLink();
    link.attach(hostEnd(hostThread.routedPort));
    const router = routedDaemon(stubDaemon(rooms.searched, asked), link);
    const began = performance.now();
    const result = await router.request({ path: `/api/session/s_stall/search?${BOMB_QUERY}`, method: "GET", deadlineMs: 800 });
    const took = performance.now() - began;
    check("C: a search past its 800 ms deadline ends as a timeout at the deadline", result.kind === "timeout" && took > 700 && took < 1100, `${result.kind} after ${took.toFixed(0)} ms`);
    const gone = PLANTED ? null : await threadGoneAfter(hostThread, performance.now(), 2000);
    check(`C: the deadline ends the Worker's thread within ${THREAD_GONE_MS} ms`, PLANTED || (gone !== null && gone.killExitMs < THREAD_GONE_MS), gone === null ? "no exit seen" : `${gone.killExitMs.toFixed(1)} ms`);
    check("C: the daemon was asked for no search", asked.length === 0, JSON.stringify(asked));
  } finally { await hostThread.stop(); }
}

// ── the pool ──────────────────────────────────────────────────────────────────────────────────────

const median = (values: number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

function plainJob(root: string, query: string, body?: string): SearchJob {
  return { kind: "search", base: root, query: new Map(new URLSearchParams(query)), body, session: "s_stall" };
}

/** D1. A Worker that runs out of memory answers null and ends alone. The entry is a script that fills its heap; the limit is 64 MB. */
async function caseMemory(): Promise<void> {
  const entry = join(scratchDir("search-stall-oom-"), "oom_worker.cjs");
  writeFileSync(entry, "const { parentPort } = require('node:worker_threads'); parentPort.on('message', () => { const hold = []; for (;;) hold.push(new Array(100000).fill(1)); });\n");
  const pool = new SearchWorkers({ entry, memoryMb: 64 });
  const began = performance.now();
  const done = await pool.run(plainJob("/", "q=x"), new AbortController().signal);
  await sleep(100);
  const stats = pool.stats();
  check("D: a Worker that reaches its 64 MB limit answers null, ends alone and leaves the host standing", done === null && stats.exited === 1 && stats.busy === 0 && stats.idle === 0, `${JSON.stringify(stats)} after ${(performance.now() - began).toFixed(0)} ms`);
  const sound = await new SearchWorkers().run(plainJob(scratchDir("search-stall-ok-"), "q=x"), new AbortController().signal);
  check("D: a pool with the real entry answers after that", sound !== null && sound.body === NO_MATCH, sound === null ? "null" : sound.body);
}

/** D2. What one Worker a job costs against a Worker kept for the next, on a workspace of 200 small files. */
async function caseColdAndWarm(): Promise<void> {
  const base = scratchDir("search-stall-cost-");
  mkdirSync(join(base, "ws"), { recursive: true });
  for (let at = 0; at < 200; at += 1) writeFileSync(join(base, "ws", `f${at}.txt`), `line ${at}\nneedle ${at}\n`);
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
  console.log(`  D: a search of 200 files, median of 15: a Worker each job ${coldMs.toFixed(1)} ms (first ${coldTimes[0].toFixed(1)}), a Worker kept ${warmMs.toFixed(1)} ms (first ${warmTimes[0].toFixed(1)}); spawned ${cold.stats().spawned} and ${warm.stats().spawned}`);
  check("D: a Worker kept for the next job is faster than a new one a job, and 15 jobs spawn one", warmMs < coldMs && warm.stats().spawned === 1 && cold.stats().spawned === 15, `${warmMs.toFixed(1)} against ${coldMs.toFixed(1)} ms`);
  warm.close();
}

/** D3. A body of 7 MB through a Worker: the clone of the string is the cost the thread boundary adds. */
async function caseLargeBody(): Promise<void> {
  const base = scratchDir("search-stall-body-");
  mkdirSync(join(base, "ws"), { recursive: true });
  writeFileSync(join(base, "ws", "a.txt"), "needle\n");
  writeFileSync(join(base, "ws", "big.txt"), "the editor's buffer replaces this file\n");
  const big = Array.from({ length: 135_000 }, (_, at) => `row ${at} ${at % 7 === 0 ? "needle" : "hay"} ${"x".repeat(40)}`).join("\n");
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
  console.log(`  D: a ${(Buffer.byteLength(body) / 1e6).toFixed(1)} MB body: ${workerMs.toFixed(0)} ms through a warm Worker, ${loopMs.toFixed(0)} ms on this thread`);
  check("D: the 7 MB body is answered through a Worker with the answer the same job gives on one thread", viaWorker !== null && inLoop !== null && viaWorker.body === inLoop.body && viaWorker.body.includes("big.txt"), viaWorker === null ? "null" : viaWorker.body.slice(0, 100));
  pool.close();
}

async function main(): Promise<number> {
  const runLength = runFor(2000);
  console.log(`${PLANTED ? "PLANTED: the search runs on the host's loop\n" : ""}the pathological line is ${runLength} a's and a b (one match about two seconds on this machine)`);
  await caseBounded(runLength);
  await caseUnbounded();
  await caseDeadline();
  await caseMemory();
  await caseColdAndWarm();
  await caseLargeBody();
  console.log(failures === 0 ? "search_worker_stall: ok" : `search_worker_stall: ${failures} check(s) FAILED`);
  return failures === 0 ? 0 : 1;
}

if (isMainThread) {
  main().then((code) => { process.exit(code); }).catch((err: unknown) => {
    console.error(`search_worker_stall: FAIL (no verdict) — ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
    process.exit(2);
  });
} else if (parentPort !== null) host();
