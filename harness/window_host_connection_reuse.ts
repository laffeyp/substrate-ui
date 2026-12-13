// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// harness/window_host_connection_reuse.ts — check 5 of the window host's connection test.
//
// A Node script, no Electron. It starts the daemon from server.py on a scratch state root (through
// daemon_requests_rig) and drives the window host's connection module against it:
//   5. (sprint 684, daemon HTTP/1.1) two sequential requests from one host ride one socket, 200
//      requests over 64 sockets reuse them, a refusal sent before the route read its body closes
//      its connection instead of corrupting the next request, a record stream answers `Connection:
//      close`, and a request that fails with ECONNRESET on a reused connection is sent once more,
//      on a fresh one.
// Exit 0: every check held. Exit 1: a check failed. Exit 2: the run itself failed.

import * as http from "node:http";
import { join } from "node:path";
import {
  DaemonRequests,
  recordEventsPath,
  sessionEventsPath,
  type RequestResult,
} from "../electron/window_host/requests";
import { burst, check, runTest, withDaemon } from "./daemon_requests_rig";
import { type SessionManifest } from "./library/committed_records";
import { scratchDir } from "./library/scratch_folders";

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
  manifests: Record<string, SessionManifest>,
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
async function checkStreamsClose(
  requests: DaemonRequests,
  manifest: SessionManifest,
): Promise<void> {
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

async function checkBurstReuse(requests: DaemonRequests): Promise<void> {
  let reused = 0;
  let sent = 0;
  for (let round = 0; round < 2; round++) {
    const results = await burst(requests);
    reused += results.filter((result) => result.kind === "response" && result.reusedSocket).length;
    sent += results.length;
  }
  check(
    "reuse: 200 requests over 64 sockets reuse them (card 680 measured 0 of 200 on the HTTP/1.0 daemon)",
    reused > 0,
    `${reused} of ${sent} on a reused connection`,
  );
}

async function main(): Promise<void> {
  const dir = scratchDir("wh-");
  await checkResetRetry(dir);
  await withDaemon(async ({ requests, manifests }) => {
    await checkBurstReuse(requests);
    await checkKeepAlive(requests, manifests);
  });
}

runTest("window_host_connection_reuse", main);
