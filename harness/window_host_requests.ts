// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// harness/window_host_requests.ts — the test of electron/window_host/requests.ts (sprint 680).
//
// A Node script, no Electron. It installs 651's three committed records in a fresh state root,
// starts the daemon from server.py on it (the Unix socket at <state>/daemon.sock; it stops only
// that process group), and drives the window host's connection module against it:
//   1. every envelope of the three records, on both streams, equals 651's capture (zero
//      differences);
//   2. a 100 ms deadline on a held route answers a typed timeout, a cancel a typed cancelled, a
//      request queued behind a full agent the same, each told apart by `error.cause`;
//   3. a refused connect retries inside the deadline and is counted;
//   4. 100 requests at once all answer, with no refusal surfacing.
//   5. (sprint 684, daemon HTTP/1.1) two sequential requests from one host ride one socket, 200
//      requests over 64 sockets reuse them, a refusal sent before the route read its body closes
//      its connection instead of corrupting the next request, a record stream answers `Connection:
//      close`, and a request that fails with ECONNRESET on a reused connection is sent once more,
//      on a fresh one.
// Exit 0: every check held. Exit 1: a check failed. Exit 2: the run itself failed.

import { spawn } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import * as http from "node:http";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import {
  Cancelled,
  DaemonRequests,
  DeadlineExceeded,
  SseParser,
  daemonSocketPath,
  recordEventsPath,
  sessionEventsPath,
  type RequestResult,
  type StreamEnd,
} from "../electron/window_host/requests";
import { scratchDir } from "./library/scratch_folders";
import { ServerHandle } from "./shakeout/lib/server";

const FIXTURES = join(__dirname, "fixtures", "golden_master");
const HOME_TOKEN = "$HOME";
/** A Unix socket path is limited to sizeof(sun_path): 104 bytes on macOS (unix(4)). */
const SOCKET_PATH_LIMIT = 104;

let failures = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
}

const ms = (value: number): string => `${value.toFixed(1)} ms`;

// ── records and captures
// ──────────────────────────────────────────────────────────────────────────

interface Manifest {
  session_id: string;
  record_root: string;
  workspace: string;
}
type StreamEvent =
  | { event: "open" }
  | { event: "envelope"; envelope: unknown }
  | { event: "close" }
  | { event: "error" };

/** Put the committed records into the state root the way the kernel left them: a session directory
 *  each, its manifest pointing at this state root, an empty workspace (as golden_master.ts
 *  `installRecords`). */
function installRecords(state: string): Record<string, Manifest> {
  const out: Record<string, Manifest> = {};
  for (const name of readdirSync(join(FIXTURES, "records")).sort()) {
    const source = join(FIXTURES, "records", name);
    const manifest = JSON.parse(
      readFileSync(join(source, "session.json"), "utf8").split(HOME_TOKEN).join(state),
    ) as Manifest;
    const target = join(state, "sessions", manifest.session_id);
    mkdirSync(manifest.workspace, { recursive: true });
    cpSync(join(source, "record"), join(target, "record"), { recursive: true });
    writeFileSync(join(target, "manifest.json"), JSON.stringify(manifest, null, 2));
    out[name] = manifest;
  }
  return out;
}

const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([left], [right]) => (left < right ? -1 : 1)))
      : item,
  );

/** Opens one stream the way a pane does and records what `EventSource` would have handed the
 * client. */
function observeStream(
  requests: DaemonRequests,
  path: string,
): Promise<{ events: StreamEvent[]; end: StreamEnd }> {
  return new Promise((resolve) => {
    const events: StreamEvent[] = [];
    requests.openStream({
      path,
      openDeadlineMs: 30_000,
      handlers: {
        onOpen: () => events.push({ event: "open" }),
        onEnvelope: (envelope) => events.push({ event: "envelope", envelope }),
        onEnd: (end) => {
          if (end.kind === "close" || end.kind === "error") events.push({ event: end.kind });
          resolve({ events, end });
        },
      },
    });
  });
}

function firstDifference(want: StreamEvent[], got: StreamEvent[]): string | null {
  const shared = Math.min(want.length, got.length);
  for (let index = 0; index < shared; index++) {
    if (canonical(want[index]) !== canonical(got[index]))
      return `event #${index}: want ${JSON.stringify(want[index])}, got ${JSON.stringify(got[index])}`;
  }
  return want.length === got.length ? null : `${want.length} events wanted, ${got.length} received`;
}

async function checkRecords(
  requests: DaemonRequests,
  manifests: Record<string, Manifest>,
): Promise<void> {
  const jobs = Object.entries(manifests).flatMap(([name, manifest]) => {
    const capture = JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), "utf8")) as {
      streams: { session: StreamEvent[]; by_path: StreamEvent[] };
    };
    return [
      {
        name,
        stream: "session",
        want: capture.streams.session,
        path: sessionEventsPath(manifest.session_id, -1),
      },
      {
        name,
        stream: "by_path",
        want: capture.streams.by_path,
        path: recordEventsPath(manifest.record_root, -1),
      },
    ];
  });
  // All six at once, as a window attaching several panes opens them.
  const observed = await Promise.all(jobs.map((job) => observeStream(requests, job.path)));
  let compared = 0;
  let differing = 0;
  jobs.forEach((job, index) => {
    const difference = firstDifference(job.want, observed[index].events);
    const envelopes = observed[index].events.filter((event) => event.event === "envelope").length;
    compared += job.want.length;
    if (difference) differing += 1;
    check(
      `records: ${job.name} ${job.stream} stream equals the capture`,
      difference === null,
      difference ??
        `${envelopes} envelopes, ${job.want.length} events, ends ${observed[index].events.at(-1)?.event}`,
    );
  });
  check(
    "records: zero differences over all streams",
    differing === 0,
    `${compared} events compared in ${jobs.length} streams, ${differing} streams differ`,
  );
}

// ── parser, paths
// ─────────────────────────────────────────────────────────────────────────────────

function checkParser(): void {
  const feed = (chunks: Array<string | number[]>): string[] => {
    const parser = new SseParser();
    return chunks.flatMap((chunk) =>
      parser
        .push(typeof chunk === "string" ? new TextEncoder().encode(chunk) : Uint8Array.from(chunk))
        .map((event) => `${event.type}:${event.data}`),
    );
  };
  check(
    "parser: a frame split in three chunks",
    feed(["id: 4\nda", 'ta: {"a":1}', "\n\n"]).join("|") === 'message:{"a":1}',
  );
  check(
    "parser: CRLF split between chunks is one terminator",
    feed(["data: x\r", "\n\r", "\n"]).join("|") === "message:x",
  );
  check("parser: a comment dispatches nothing", feed([": ping\n\n"]).length === 0);
  check(
    "parser: `event: end` names its type",
    feed(["event: end\ndata: end\n\n"]).join("|") === "end:end",
  );
  check(
    "parser: data lines join with LF",
    feed(["data: a\ndata: b\n\n"]).join("|") === "message:a\nb",
  );
  check(
    "parser: a multibyte character split between chunks",
    feed([
      [0x64, 0x61, 0x74, 0x61, 0x3a, 0x20, 0xc3],
      [0xa9, 0x0a, 0x0a],
    ]).join("|") === "message:é",
  );
}

function checkPaths(): void {
  check(
    "socket path: SUBSTRATE_DAEMON_SOCK wins",
    daemonSocketPath({ SUBSTRATE_DAEMON_SOCK: "/a/b.sock", SUBSTRATE_HOME: "/h" }) === "/a/b.sock",
  );
  check(
    "socket path: <SUBSTRATE_HOME>/daemon.sock",
    daemonSocketPath({ SUBSTRATE_HOME: "/h" }) === "/h/daemon.sock",
  );
  check(
    "socket path: ~/.substrate/daemon.sock by default",
    daemonSocketPath({}).endsWith("/.substrate/daemon.sock"),
  );
}

// ── deadlines and cancels on a held route
// ─────────────────────────────────────────────────────────

/** A route that never answers: it accepts the request and holds it. */
function holdRoute(path: string): Promise<http.Server> {
  const server = http.createServer(() => undefined);
  return new Promise((resolve) => server.listen(path, () => resolve(server)));
}

const isTimeout = (result: RequestResult | StreamEnd, deadlineMs?: number): boolean =>
  result.kind === "timeout" && (deadlineMs === undefined || result.deadlineMs === deadlineMs);
const isCancelled = (result: RequestResult | StreamEnd, why: string): boolean =>
  result.kind === "cancelled" && result.why === why;

async function checkHeldRoute(requests: DaemonRequests, held: string): Promise<void> {
  const t0 = performance.now();
  const timedOut = await requests.request({ path: "/api/bundles", deadlineMs: 100 });
  const took = performance.now() - t0;
  check(
    "deadline: 100 ms on a held route answers a typed timeout",
    isTimeout(timedOut, 100) && took >= 99 && took < 1000,
    `${timedOut.kind} after ${ms(took)}`,
  );

  const stop = new AbortController();
  const pending = requests.request({
    path: "/api/bundles",
    deadlineMs: 10_000,
    signal: stop.signal,
  });
  await sleep(50);
  stop.abort("pane closed");
  const cancelled = await pending;
  check(
    "cancel: the caller's abort answers a typed cancelled with its reason",
    isCancelled(cancelled, "pane closed"),
    JSON.stringify(cancelled),
  );

  const before = new AbortController();
  before.abort("window closed");
  const already = await requests.request({
    path: "/api/bundles",
    deadlineMs: 10_000,
    signal: before.signal,
  });
  check(
    "cancel: a signal already aborted answers cancelled at once",
    isCancelled(already, "window closed"),
    JSON.stringify(already),
  );

  // The two abort reasons reach Node's own error as `cause`, which is what the typed answer reads.
  const [byDeadline, byCancel] = await Promise.all(
    [new DeadlineExceeded(100), new Cancelled("pane closed")].map(
      (reason) =>
        new Promise<unknown>((resolve) => {
          const ac = new AbortController();
          const req = http.request(
            { socketPath: held, path: "/", signal: ac.signal },
            () => undefined,
          );
          req.on("error", (err: Error & { code?: string }) => resolve(err));
          req.end();
          ac.abort(reason);
        }),
    ),
  );
  const causeIs = (err: unknown, kind: new (...args: never[]) => Error): boolean =>
    (err as Error).cause instanceof kind;
  check(
    "cause: Node's AbortError carries each reason as error.cause",
    causeIs(byDeadline, DeadlineExceeded) && causeIs(byCancel, Cancelled),
    `code ${(byDeadline as { code?: string }).code}, node ${process.versions.node}`,
  );
}

/** A request waiting for a slot stays under its deadline and its cancel, and leaves no entry
 * behind. */
async function checkQueue(held: string): Promise<void> {
  const narrow = new DaemonRequests({ socketPath: held, maxSockets: 1 });
  const holder = new AbortController();
  const first = narrow.request({ path: "/api/bundles", deadlineMs: 10_000, signal: holder.signal });
  await sleep(50);
  const q0 = performance.now();
  const queuedTimeout = await narrow.request({ path: "/api/bundles", deadlineMs: 100 });
  const queuedTook = performance.now() - q0;
  const queuedStop = new AbortController();
  const queuedCancel = narrow.request({
    path: "/api/bundles",
    deadlineMs: 10_000,
    signal: queuedStop.signal,
  });
  await sleep(20);
  const queuedWhile = narrow.agentState().queued;
  queuedStop.abort("pane closed");
  const queuedAnswer = await queuedCancel;
  check(
    "queue: a request waiting for the one socket times out typed at its own deadline",
    isTimeout(queuedTimeout) && queuedTook >= 99 && queuedTook < 1000,
    `${queuedTimeout.kind} after ${ms(queuedTook)} while the held request had 10 s`,
  );
  check(
    "queue: a request waiting for the one socket is cancelled typed",
    isCancelled(queuedAnswer, "pane closed"),
    JSON.stringify(queuedAnswer),
  );
  holder.abort("pane closed");
  const firstAnswer = await first;
  await sleep(50);
  const after = narrow.agentState();
  check(
    "queue: nothing stays queued or open after the three end",
    isCancelled(firstAnswer, "pane closed") &&
      queuedWhile === 1 &&
      after.queued === 0 &&
      after.busy === 0,
    `held request ${firstAnswer.kind}; queued while waiting ${queuedWhile}; after ${JSON.stringify(after)}`,
  );
  narrow.destroy();
}

async function checkDeadlines(dir: string): Promise<void> {
  const held = join(dir, "held.sock");
  const server = await holdRoute(held);
  const requests = new DaemonRequests({ socketPath: held });
  try {
    await checkHeldRoute(requests, held);
    await checkQueue(held);
    // A stream that never gets its response head ends at its open deadline.
    const open = await new Promise<StreamEnd>((resolve) => {
      requests.openStream({
        path: sessionEventsPath("x", -1),
        openDeadlineMs: 100,
        handlers: { onOpen: () => undefined, onEnvelope: () => undefined, onEnd: resolve },
      });
    });
    check(
      "stream: no response head within the open deadline ends as a typed timeout",
      isTimeout(open, 100),
      open.kind,
    );
  } finally {
    requests.destroy();
    server.closeAllConnections();
    server.close();
  }
}

// ── refused connects
// ──────────────────────────────────────────────────────────────────────────────

/** A socket file with nothing listening: a process binds one and is killed, so nothing removes the
 * file. */
async function staleSocket(path: string): Promise<void> {
  const child = spawn(
    process.execPath,
    [
      "-e",
      `require("node:net").createServer().listen(process.argv[1], () => process.kill(process.pid, "SIGKILL"))`,
      path,
    ],
    { stdio: "ignore" },
  );
  await new Promise((resolve) => child.once("exit", resolve));
  if (!existsSync(path)) throw new Error(`no stale socket at ${path}`);
}

async function checkRefusals(dir: string): Promise<void> {
  const stale = join(dir, "stale.sock");
  await staleSocket(stale);
  const seen: number[] = [];
  const requests = new DaemonRequests({
    socketPath: stale,
    onRetry: (info) => seen.push(info.delayMs),
  });
  try {
    const t0 = performance.now();
    const refused = await requests.request({ path: "/api/bundles", deadlineMs: 300 });
    const took = performance.now() - t0;
    check(
      "refused: a connect refused all through its deadline answers a typed timeout, retries counted",
      isTimeout(refused, 300) && refused.retries >= 1 && refused.retries === seen.length,
      `${refused.kind} after ${ms(took)}, ${refused.retries} retries, delays ${seen.join(", ")} ms`,
    );
    check(
      "refused: the first retry waits 10 ms and each further one doubles",
      seen[0] === 10 &&
        seen.slice(1).every((delay, index) => delay === Math.min(seen[index] * 2, 250)),
      `delays ${seen.join(", ")} ms`,
    );
    await checkRetryUntilUp(requests, dir, stale);
    const missing = new DaemonRequests({ socketPath: join(dir, "missing.sock") });
    const gone = await missing.request({ path: "/api/bundles", deadlineMs: 2_000 });
    check(
      "refused: a socket file that does not exist fails at once, unretried",
      gone.kind === "failed" && gone.code === "ENOENT" && gone.retries === 0,
      JSON.stringify(gone),
    );
    missing.destroy();
  } finally {
    requests.destroy();
  }
}

/** The daemon comes up (a live socket renamed over the stale file) while a request is retrying. */
async function checkRetryUntilUp(
  requests: DaemonRequests,
  dir: string,
  stale: string,
): Promise<void> {
  const live = join(dir, "live.sock");
  const server = http.createServer((_req, res) => {
    res.end("{}");
  });
  await new Promise<void>((resolve) => server.listen(live, resolve));
  let swappedAt = 0;
  const swap = setTimeout(() => {
    renameSync(live, stale);
    swappedAt = performance.now();
  }, 150);
  const t1 = performance.now();
  const answered = await requests.request({ path: "/api/bundles", deadlineMs: 5_000 });
  const arrived = performance.now();
  clearTimeout(swap);
  const retries = answered.retries;
  check(
    "refused: a request retrying reaches the daemon once it is up",
    answered.kind === "response" &&
      answered.status === 200 &&
      retries >= 1 &&
      arrived > swappedAt &&
      swappedAt > 0,
    `${answered.kind} after ${ms(arrived - t1)}, ${retries} retries`,
  );
  server.closeAllConnections();
  server.close();
}

// ── the daemon: bursts, a stream cancel
// ───────────────────────────────────────────────────────────

const summarize = (results: RequestResult[]) => {
  const ok = results.filter((r) => r.kind === "response" && r.status === 200);
  const refusals = results.filter((r) => r.kind === "failed" && r.code === "ECONNREFUSED").length;
  const retries = results.reduce((sum, r) => sum + r.retries, 0);
  const queued = results.map((r) => (r.kind === "response" ? r.queuedMs : 0));
  const reused = results.filter((r) => r.kind === "response" && r.reusedSocket).length;
  return {
    answered: ok.length,
    others: results.length - ok.length,
    refusals,
    retries,
    maxQueuedMs: Math.max(...queued),
    reused,
  };
};

async function checkDaemon(
  requests: DaemonRequests,
  manifests: Record<string, Manifest>,
): Promise<void> {
  const probe = await requests.request({ path: "/api/bundles", deadlineMs: 10_000 });
  check(
    "daemon: GET /api/bundles over the socket answers 200 JSON",
    probe.kind === "response" && probe.status === 200 && probe.body.length > 2,
    probe.kind === "response" ? `${probe.body.length} bytes` : probe.kind,
  );

  let reusedTotal = 0;
  let sentTotal = 0;
  for (const round of [1, 2]) {
    const t0 = performance.now();
    const results = await Promise.all(
      Array.from({ length: 100 }, () =>
        requests.request({ path: "/api/bundles", deadlineMs: 20_000 }),
      ),
    );
    const s = summarize(results);
    reusedTotal += s.reused;
    sentTotal += results.length;
    check(
      `burst ${round}: 100 requests at once all answer 200, no refusal surfaces`,
      s.answered === 100 && s.refusals === 0,
      `${s.answered} answered, ${s.others} not, ${s.refusals} refusals surfaced, ${s.retries} connect retries, longest queue wait ${ms(s.maxQueuedMs)}, ${s.reused} on a reused connection, ${ms(performance.now() - t0)} for the burst, agent ${JSON.stringify(requests.agentState())}`,
    );
  }

  check(
    "reuse: 200 requests over 64 sockets reuse them (card 680 measured 0 of 200 on the HTTP/1.0 daemon)",
    reusedTotal > 0,
    `${reusedTotal} of ${sentTotal} on a reused connection`,
  );
  await checkKeepAlive(requests, manifests);

  // A stream held open past its record's end stays open until its pane cancels it.
  const manifest = Object.values(manifests)[0];
  const last =
    (await observeStream(requests, sessionEventsPath(manifest.session_id, -1))).events.filter(
      (e) => e.event === "envelope",
    ).length - 1;
  const outcome = await new Promise<StreamEnd>((resolve) => {
    const handle = requests.openStream({
      path: sessionEventsPath(manifest.session_id, last + 1000),
      openDeadlineMs: 10_000,
      handlers: {
        onOpen: () => setTimeout(() => handle.cancel("pane closed"), 100),
        onEnvelope: () => undefined,
        onEnd: resolve,
      },
    });
  });
  check(
    "stream: a pane's cancel of an open stream ends it cancelled",
    outcome.kind === "cancelled" && outcome.why === "pane closed",
    JSON.stringify(outcome),
  );
}

// ── connection reuse (sprint 684)
// ─────────────────────────────────────────────────────────────────

type Answer = Extract<RequestResult, { kind: "response" }>;
const answered = (result: RequestResult): result is Answer => result.kind === "response";
/** One line for a check's detail: status, connection header and whether the socket was reused, or
 * the typed end. */
const describe = (result: RequestResult): string =>
  answered(result)
    ? `${result.status}, connection ${String(result.headers.connection)}, reusedSocket ${result.reusedSocket}`
    : result.kind;

/** What an HTTP/1.1 daemon owes a host that keeps its connections: the next request rides the same
 *  socket, a refusal whose body no route read ends its connection, a stream ends its own. */
async function checkKeepAlive(
  requests: DaemonRequests,
  manifests: Record<string, Manifest>,
): Promise<void> {
  const solo = new DaemonRequests({ socketPath: requests.socketPath, maxSockets: 1 });
  try {
    await checkSocketReuse(solo);
  } finally {
    solo.destroy();
  }
  await checkStreamsClose(requests, Object.values(manifests)[0]);
}

const bundles = (solo: DaemonRequests): Promise<RequestResult> =>
  solo.request({ path: "/api/bundles", deadlineMs: 10_000 });
const jsonBody = { "Content-Type": "application/json" };

async function checkSocketReuse(solo: DaemonRequests): Promise<void> {
  const first = await bundles(solo);
  const second = await bundles(solo);
  const ridesOne =
    answered(first) && answered(second) && !first.reusedSocket && second.reusedSocket;
  check(
    "reuse: two sequential requests from one host go over one socket",
    ridesOne &&
      answered(second) &&
      second.status === 200 &&
      answered(first) &&
      first.body.equals(second.body),
    `first ${describe(first)}; second ${describe(second)}`,
  );
  await checkUnreadBody(solo, second);
  await checkReadBody(solo);
}

/** A refusal sent before its route reads the body: the unread bytes must not become the next
 * request. */
async function checkUnreadBody(solo: DaemonRequests, expected: RequestResult): Promise<void> {
  const refused = await solo.request({
    path: "/api/no-such-endpoint",
    method: "POST",
    headers: jsonBody,
    body: "x".repeat(2_000),
    deadlineMs: 10_000,
  });
  const after = await bundles(solo);
  check(
    "reuse: a refusal whose body was unread answers 404 and closes its connection",
    answered(refused) && refused.status === 404 && refused.headers.connection === "close",
    describe(refused),
  );
  const intact = answered(after) && answered(expected) && after.body.equals(expected.body);
  check(
    "reuse: the request after that refusal answers 200 on a fresh connection",
    intact && answered(after) && after.status === 200 && !after.reusedSocket,
    describe(after),
  );
}

/** A POST whose route reads its body keeps the connection. */
async function checkReadBody(solo: DaemonRequests): Promise<void> {
  const read = await solo.request({
    path: "/api/workspaces",
    method: "POST",
    headers: jsonBody,
    body: "{}",
    deadlineMs: 10_000,
  });
  const next = await bundles(solo);
  const kept =
    answered(read) && read.headers.connection !== "close" && answered(next) && next.reusedSocket;
  check(
    "reuse: a request whose body its route read keeps its connection",
    kept && answered(read) && read.status === 400,
    `${describe(read)}; next ${describe(next)}`,
  );
}

/** Both record streams answer `Connection: close`: they hold their own connection to its end. */
async function checkStreamsClose(requests: DaemonRequests, manifest: Manifest): Promise<void> {
  const streams: Array<[string, string]> = [
    ["session", sessionEventsPath(manifest.session_id, -1)],
    ["by-path", recordEventsPath(manifest.record_root, -1)],
  ];
  for (const [label, path] of streams) {
    const connection = await new Promise<string | undefined>((resolve) => {
      const req = http.request({ socketPath: requests.socketPath, path, agent: false }, (res) => {
        resolve(res.headers.connection);
        res.destroy();
      });
      req.on("error", () => resolve(undefined));
      req.end();
    });
    check(
      `stream: the ${label} stream answers Connection: close`,
      connection === "close",
      String(connection),
    );
  }
}

/** A daemon that closes a reused connection as the next request arrives on it: the host sends that
 * request once more. */
async function checkResetRetry(dir: string): Promise<void> {
  const path = join(dir, "reset.sock");
  const seen = new Set<unknown>();
  let mode: "reuse-reset" | "fresh-reset" = "reuse-reset";
  const server = http.createServer((req, res) => {
    const known = seen.has(req.socket);
    seen.add(req.socket);
    if (mode === "fresh-reset" || known) {
      req.socket.destroy();
      return;
    }
    res.end("{}");
  });
  await new Promise<void>((resolve) => server.listen(path, resolve));
  const requests = new DaemonRequests({ socketPath: path, maxSockets: 1 });
  try {
    const one = await requests.request({ path: "/a", deadlineMs: 5_000 });
    const two = await requests.request({ path: "/b", deadlineMs: 5_000 });
    check(
      "reset: ECONNRESET on a reused connection before any answer byte is sent once more, on a fresh connection",
      one.kind === "response" &&
        two.kind === "response" &&
        two.status === 200 &&
        !two.reusedSocket &&
        requests.resetRetries === 1,
      `${two.kind === "response" ? `${two.status}, reusedSocket ${two.reusedSocket}` : two.kind}, resetRetries ${requests.resetRetries}`,
    );
    mode = "fresh-reset";
    const fresh = new DaemonRequests({ socketPath: path, maxSockets: 1 });
    const failed = await fresh.request({ path: "/c", deadlineMs: 5_000 });
    check(
      "reset: ECONNRESET on a fresh connection is not retried",
      failed.kind === "failed" && failed.code === "ECONNRESET" && fresh.resetRetries === 0,
      `${failed.kind === "failed" ? failed.code : failed.kind}, resetRetries ${fresh.resetRetries}`,
    );
    fresh.destroy();
  } finally {
    requests.destroy();
    server.closeAllConnections();
    server.close();
  }
}

// ── main
// ──────────────────────────────────────────────────────────────────────────────────────────

async function main(): Promise<number> {
  checkParser();
  checkPaths();
  const dir = scratchDir("wh-");
  await checkDeadlines(dir);
  await checkRefusals(dir);
  await checkResetRetry(dir);

  delete process.env.SUBSTRATE_DAEMON_SOCK;
  const server = new ServerHandle();
  const socketPath = daemonSocketPath({ SUBSTRATE_HOME: server.substrateHome });
  if (socketPath.length >= SOCKET_PATH_LIMIT)
    throw new Error(
      `the daemon's socket path is ${socketPath.length} bytes; a Unix socket allows ${SOCKET_PATH_LIMIT - 1}: ${socketPath}`,
    );
  const manifests = installRecords(server.substrateHome);
  const requests = new DaemonRequests({ socketPath });
  try {
    await server.start();
    await checkRecords(requests, manifests);
    await checkDaemon(requests, manifests);
  } finally {
    requests.destroy();
    await server.stop();
  }
  console.log(
    failures === 0
      ? "window_host_requests: ok"
      : `window_host_requests: ${failures} check(s) FAILED`,
  );
  return failures === 0 ? 0 : 1;
}

main()
  .then((code) => process.exit(code))
  .catch((err: unknown) => {
    console.error(
      `window_host_requests: FAIL (no verdict) — ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
    );
    process.exit(2);
  });
