// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// harness/request_deadlines.ts — the test of card 692: every request has a deadline that starts at
// the call, a pane's close cancels what only reads, a request queued before the port arrives times
// out, and a dead daemon fails a request instead of holding it.
//
// A Node script, no Electron. The page's ends (`ElectronSubstrateClient`, `windowFetch`) run over
// real `MessageChannel`s against the window host's own handler (`attachPane`, `attachWindow`,
// src/window_host/main.ts) and a real `DaemonRequests` (Node `http` on a Unix socket), and the
// daemon is a stub that holds the routes this test names. The signals the page writes are read from
// the page's own buffer.
//   1. the route table (src/renderer/transport/route_family.ts): every family the vocabulary names
//      has a deadline entry, the held turn POST and /language have none, paths classify as the
//      daemon routes them, and a request completes on close exactly when it can change state;
//   2. a deadline ends a held request as a typed timeout at its time and writes REQUEST_TIMED_OUT
//      (pane_id, route_family, deadline_ms); the host's socket to the daemon is cut;
//   3. a family with no deadline holds past any bound (the held /language), and a pane's close
//      cancels it: the host cuts the socket, the request answers `cancelled` and REQUEST_CANCELLED
//      (pane_closed, language) is written from the host's account;
//   4. a request that can change state is not cancelled by the close that follows it (⌘W: `/end`
//      and the drop in one tick): it is answered, nothing is written for it, and the port closes
//      after;
//   5. a request made before the pane's port arrives has its deadline from the call: it times out
//      unsent, REQUEST_TIMED_OUT is written, and the host never sees it; one whose port arrives in
//      time reaches the host with what is left of the deadline;
//   6. the window's link: the same, as a `TimeoutError` rejection, with the queue visible to
//      `windowLinkObserver`; its timeout and its caller's abort write REQUEST_TIMED_OUT and
//      REQUEST_CANCELLED (aborted) with `window_id` and no `pane_id` (sprint 696);
//   7. a daemon that is gone fails a request at once (ENOENT) and a daemon that refuses fails one
//      after CONNECT_RETRY_BOUND_MS, with a deadline and without one.
// Exit 0: every check held. Exit 1: a check failed. Exit 2: the run itself failed.

import * as http from "node:http";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import {
  completesOnClose,
  deadlineOf,
  routeFamily,
  ROUTE_DEADLINES_MS,
} from "../src/renderer/transport/route_family";
import type { RequestTimedOutRouteFamily } from "../src/renderer/vocabulary/signals.gen";
import { CONNECT_RETRY_BOUND_MS, DaemonRequests } from "../src/window_host/requests";
import { NO_DEADLINE_MS } from "../src/window_host/page_link";
import { scratchDir } from "./library/scratch_folders";
import {
  Fam,
  all,
  closeChecks,
  deadlineChecks,
  queuedChecks,
  recording,
  stubHandler,
  windowChecks,
  within,
  type Context,
  checks,
} from "./request_deadlines_port_scenes";

const CLASSIFY: Array<[string, RequestTimedOutRouteFamily]> = [
  ["/api/session", Fam.SESSION],
  ["/api/session/s_1", Fam.SESSION],
  ["/api/session/s_1/end", Fam.SESSION],
  ["/api/session/s_1/interrupt", Fam.SESSION],
  ["/api/session/s_1/turn", Fam.TURN],
  ["/api/session/s_1/language", Fam.LANGUAGE],
  ["/api/session/s_1/events?since_seq=3", Fam.STREAM],
  ["/api/session/s_1/files/watch", Fam.STREAM],
  ["/api/session/s_1/files?dir=", Fam.FILES],
  ["/api/session/s_1/file?path=a", Fam.FILES],
  ["/api/session/s_1/files/list", Fam.FILES],
  ["/api/session/s_1/lines?path=a", Fam.FILES],
  ["/api/session/s_1/bytes?path=a", Fam.FILES],
  ["/api/session/s_1/search", Fam.FILES],
  ["/api/session/s_1/search/replace", Fam.FILES],
  ["/api/session/s_1/diff", Fam.DIFF],
  ["/api/session/s_1/tasks", Fam.TASKS],
  ["/api/session/s_1/tasks/t1/stop", Fam.TASKS],
  ["/api/session/s_1/runs", Fam.RUNS],
  ["/api/session/s_1/runs/r1/stop", Fam.RUNS],
  ["/api/session/s_1/children", Fam.CHILDREN],
  ["/api/session/s_1/mcp", Fam.MCP],
  ["/api/workspaces", Fam.WORKSPACE],
  ["/api/sessions/by-workspace?path=x", Fam.WORKSPACE],
  ["/api/models", Fam.MODELS],
  ["/api/bundles", Fam.BUNDLES],
  ["/api/assays", Fam.ASSAYS],
  ["/api/assay/x", Fam.ASSAYS],
  ["/api/records/r1/topology_graph", Fam.TOPOLOGY],
  ["/api/records/r1/runs", Fam.RECORDS],
  ["/api/records/by-path/events?path=x&since_seq=1", Fam.STREAM],
  ["/api/cli/codex/status", Fam.CLI],
  ["/api/cli/codex/pty/start", Fam.CLI],
  ["/api/cli/codex/pty/stream/p1", Fam.STREAM],
  ["/api/validate", Fam.TOPOLOGY],
  ["/api/no-such-route", Fam.OTHER],
  ["/api/x?y=1", Fam.OTHER],
  ["/", Fam.OTHER],
  ["/api/sessions", Fam.OTHER],
  ["/assets/index.js", Fam.OTHER],
];

const SURVIVAL: Array<[string, string, boolean]> = [
  ["POST", "/api/session/s_1/end", true],
  ["POST", "/api/session/s_1/turn", true],
  ["POST", "/api/session/s_1/interrupt", true],
  ["PATCH", "/api/session/s_1", true],
  ["PUT", "/api/session/s_1/file?path=a", true],
  ["POST", "/api/session/s_1/search/replace", true],
  ["POST", "/api/session", true],
  ["POST", "/api/session/s_1/tasks/t/stop", true],
  ["GET", "/api/session/s_1/language", false],
  ["GET", "/api/session/s_1/files?dir=", false],
  ["POST", "/api/session/s_1/search", false],
  ["POST", "/api/validate", false],
  ["GET", "/api/models", false],
];

function tableChecks(): void {
  const families = Object.values(Fam);
  const unbounded = new Set<RequestTimedOutRouteFamily>([Fam.TURN, Fam.LANGUAGE]);
  checks.check(
    "table: every route family the vocabulary names has an entry",
    families.every((family) => family in ROUTE_DEADLINES_MS),
    `${families.length} families`,
  );
  checks.check(
    "table: the held turn POST and /language have no deadline",
    all(ROUTE_DEADLINES_MS[Fam.TURN] === null, ROUTE_DEADLINES_MS[Fam.LANGUAGE] === null),
  );
  checks.check(
    "table: every other family has a positive deadline",
    families
      .filter((family) => !unbounded.has(family))
      .every((family) => (ROUTE_DEADLINES_MS[family] ?? 0) > 0),
  );
  const wrong = CLASSIFY.filter(([path, family]) => routeFamily(path) !== family).map(
    ([path]) => `${path} -> ${routeFamily(path)}`,
  );
  checks.check(
    "table: each path classifies as the daemon routes it",
    wrong.length === 0,
    `${CLASSIFY.length} paths; wrong: ${wrong.join("; ") || "none"}`,
  );
  const badSurvival = SURVIVAL.filter(
    ([method, path, completes]) => completesOnClose(method, path) !== completes,
  ).map(([method, path]) => `${method} ${path}`);
  checks.check(
    "table: a request completes on close exactly when it can change state",
    badSurvival.length === 0,
    badSurvival.join("; "),
  );
  checks.check(
    "table: a caller's own timeoutMs replaces the family's",
    all(
      deadlineOf(Fam.SESSION, 123) === 123,
      deadlineOf(Fam.TURN, 5) === 5,
      deadlineOf(Fam.TURN) === null,
    ),
  );
}

async function staleSocket(path: string): Promise<void> {
  const child = spawn(
    process.execPath,
    ["-e", "require('net').createServer().listen(process.argv[1], () => console.log('up'))", path],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  await new Promise<void>((resolve) => child.stdout.once("data", () => resolve()));
  child.kill("SIGKILL");
  await new Promise<void>((resolve) => child.once("exit", () => resolve()));
}

async function deadChecks(context: Context): Promise<void> {
  const gone = new DaemonRequests({ socketPath: join(context.dir, "none.sock") });
  const first = Date.now();
  const absent = await gone.request({ path: "/api/models", deadlineMs: NO_DEADLINE_MS });
  checks.check(
    "dead: a socket that is gone fails a request with no deadline at once",
    all(
      absent.kind === "failed",
      (absent as { code?: string }).code === "ENOENT",
      Date.now() - first < 200,
    ),
    `${absent.kind} after ${Date.now() - first} ms`,
  );
  gone.destroy();

  const stale = join(context.dir, "stale.sock");
  await staleSocket(stale);
  const dead = new DaemonRequests({ socketPath: stale });
  const opened = Date.now();
  const noDeadline = await dead.request({
    path: "/api/session/s_dead/turn",
    method: "POST",
    body: "{}",
    deadlineMs: NO_DEADLINE_MS,
  });
  const tookNone = Date.now() - opened;
  checks.check(
    "dead: a refusing daemon fails a request with no deadline after the retry bound, where it retried for ever",
    all(
      noDeadline.kind === "failed",
      (noDeadline as { code?: string }).code === "ECONNREFUSED",
      within(tookNone, CONNECT_RETRY_BOUND_MS - 100, CONNECT_RETRY_BOUND_MS + 1_500),
    ),
    `${noDeadline.kind} after ${tookNone} ms, ${noDeadline.retries} retries`,
  );
  const second = Date.now();
  const shortDeadline = await dead.request({ path: "/api/models", deadlineMs: 400 });
  checks.check(
    "dead: a request with a deadline passed ends at the deadline",
    all(shortDeadline.kind === "timeout", Date.now() - second < 900),
    `${shortDeadline.kind} after ${Date.now() - second} ms`,
  );
  dead.destroy();
}

async function main(): Promise<void> {
  const dir = scratchDir("deadlines-");
  mkdirSync(dir, { recursive: true });
  const sock = join(dir, "d.sock");
  if (Buffer.byteLength(sock) > 100)
    throw new Error(`the socket path is too long for a Unix socket: ${sock}`);
  const server = http.createServer(stubHandler);
  await new Promise<void>((resolve) => server.listen(sock, resolve));
  const context: Context = { daemon: recording(sock), sock, dir };
  tableChecks();
  await deadlineChecks(context);
  await closeChecks(context);
  await queuedChecks(context);
  await windowChecks(context);
  await deadChecks(context);
  context.daemon.destroy();
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

main().then(
  () => {
    console.log(
      checks.failures === 0
        ? "request_deadlines: ok"
        : `request_deadlines: ${checks.failures} check(s) FAILED`,
    );
    process.exit(checks.failures === 0 ? 0 : 1);
  },
  (err: unknown) => {
    console.error(`request_deadlines: the run failed — ${String(err)}`);
    process.exit(2);
  },
);
