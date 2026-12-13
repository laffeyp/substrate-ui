// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The drivers the connection-load gates share (connection-architecture refactor, stage 1): card
// 657's harness/shakeout/connection_budget.ts (one window) and card 664's
// harness/shakeout/four_windows_load.ts (several windows). Moved out of connection_budget.ts
// without change to what they do; each now takes the window it acts on, and the bookkeeping (what
// the network did, which steps held) is an object the gate owns, so a gate with four windows keeps
// one record of all of them.
//
// What it drives, per window: session panes whose turns stream (STREAM_COMMAND prints a line every
// 0.2 s for five minutes), the editor in one pane on a workspace of its own, and in that editor
// what a person does: list the tree, open a file, type and save it, open and scroll a 100,000-line
// file, read a lines page and a bytes page of large files, let the file watch fire, and search the
// workspace.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, renameSync, rmSync } from "node:fs";
import * as net from "node:net";
import { join } from "node:path";
import type { ElectronApplication } from "playwright";
import { type Signal } from "../../../web/vocabulary/signals.gen";
import { POOL_STATS_DIR_ENV } from "../../../electron/window_host/requests";
import { daemonAt } from "../../library/daemon_client";
import { backendPids } from "../../library/process_lookup";
import type { Launch } from "../../library/launch";
import { watchDaemon } from "../../library/daemon_relay";
import { type Session } from "../../library/streaming_sessions";
import { sleep, Steps } from "../../library/step_verdicts";
import type { HangPlant } from "../../library/daemon_relay_contract";

export {
  editorWorkspace,
  exercise,
  saveBeforeSend,
  type Ctx,
  type Workspace,
} from "../../library/editor_load_exercise";
export { addFamilyFiles, exerciseFamilies } from "../../library/editor_load_families";
export {
  ATTACH_BOUND,
  createSession,
  extraSession,
  REPLY_BOUND,
  smallWorkspace,
  startStreams,
  type Session,
  type TurnStart,
} from "../../library/streaming_sessions";
export {
  clickPane as focusPane,
  paneCount,
  paneState,
  sendFromPane,
  setEditor,
  splitLargest,
  splitPane,
  startAttach,
} from "../../library/pane_driving";
export {
  heldRequests,
  isTurnPost,
  Network,
  pendingLine,
  reportTracker,
  timedOut,
  type Tracked,
} from "../../library/request_tracker";
export {
  pollUntil as until,
  POLL_MS,
  READ_BOUND,
  sleep,
  Steps,
  type Verdict,
} from "../../library/step_verdicts";
export { watchDaemon } from "../../library/daemon_relay";
export { readsNotAtDaemon, writesNotAtDaemon } from "../../library/service_host_route_checks";
export type {
  DaemonWatch,
  HangPlant,
  RelayRequest,
  RequestMatch,
} from "../../library/daemon_relay_contract";

export const QUIT_BOUND = 3_000;

// ── what the network did
// ──────────────────────────────────────────────────────────────────────────

/** Chromium's connections to the daemon, read from the operating system: the client ends of
 *  established TCP connections to `port`, minus the gate's own process (its POST /turn calls hold
 *  connections too). */
export function chromiumConnections(port: string): number {
  const out =
    spawnSync("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:ESTABLISHED", "-Fpn"], { encoding: "utf8" })
      .stdout || "";
  let pid = 0;
  let count = 0;
  for (const line of out.split("\n")) {
    if (line.startsWith("p")) pid = Number(line.slice(1));
    else if (line.startsWith("n") && line.endsWith(`->127.0.0.1:${port}`) && pid !== process.pid)
      count++;
  }
  return count;
}

// ── workspaces, sessions, streaming panes
// ─────────────────────────────────────────────────────────

/** The daemon at `origin` for a gate's own reads and writes: `library/daemon_client.ts` (sprint
 * 706), under the name sprint 704 gave it. */
export function sessionApi(origin: string): Session {
  return daemonAt(origin);
}

/** ⌘Q as the app's own quit, timed to its process's exit and its backend's. */
export async function quit(
  app: ElectronApplication,
  launch: Launch,
  steps: Steps,
  bound: number,
  who: string,
): Promise<void> {
  const gone = new Promise<void>((resolve) => app.process().once("exit", () => resolve()));
  const started = Date.now();
  await app.evaluate(({ app: electronApp }) => {
    electronApp.quit();
  });
  await gone;
  for (let tick = 0; tick < 100 && backendPids(launch.state).length > 0; tick++) await sleep(100);
  const ms = Date.now() - started;
  console.log(`${who}: quit took ${ms} ms (bound ${bound} ms)`);
  steps.verdicts.push({
    name: "quit",
    bound,
    ms,
    ok: ms <= bound,
    why: `the quit took ${ms} ms`,
    streams: "",
  });
}

// ── a request planted to hang in the host (sprint 695) ───────────────────────────────────────────

export function plantHang(launch: Launch): HangPlant | null {
  const spec = process.env.LOAD_PLANT_HANG;
  // Sprint 675: with SUBSTRATE_POOL_STATS_DIR set the hosts write their pool measurements there and
  // every gate that calls this gets the daemon relay, which counts the sockets and the requests
  // open at the daemon and writes them there on `stop`.
  if (!spec) return process.env[POOL_STATS_DIR_ENV] ? watchDaemon(launch) : null;
  const route = spec === "1" ? "GET /api/session" : spec;
  const requestLine = `${route} HTTP/1.`;
  const sock = join(launch.state, "daemon.sock");
  const real = `${sock}.real`;
  const held: { at: number; closedAt: number | null }[] = [];
  const sockets = new Set<net.Socket>();
  let relay: net.Server | null = null;
  let failed = "";
  const serve = (client: net.Socket) => {
    const up = net.connect(real);
    sockets.add(client);
    sockets.add(up);
    let holding: { at: number; closedAt: number | null } | null = null;
    client.on("data", (chunk) => {
      if (holding) return;
      if (chunk.toString("latin1", 0, requestLine.length) === requestLine) {
        holding = { at: Date.now(), closedAt: null };
        held.push(holding);
        return;
      }
      up.write(chunk);
    });
    up.on("data", (chunk) => {
      client.write(chunk);
    });
    const end = () => {
      if (holding && holding.closedAt === null) holding.closedAt = Date.now();
      client.destroy();
      up.destroy();
      sockets.delete(client);
      sockets.delete(up);
    };
    client.on("close", end);
    up.on("close", end);
    client.on("error", () => undefined);
    up.on("error", () => undefined);
  };
  const timer = setInterval(() => {
    if (relay || failed || !existsSync(sock)) return;
    try {
      renameSync(sock, real);
      relay = net.createServer(serve);
      relay.on("error", (err) => {
        failed = `the relay could not listen at ${sock}: ${err.message}`;
      });
      relay.listen(sock);
    } catch (err) {
      failed = `the relay could not take ${sock}: ${(err as Error).message}`;
    }
  }, 2);
  return {
    describe: () =>
      failed ||
      `planted hang: ${route} held by a relay at ${sock}; ${held.length} request(s) held${held.length ? ` (${held.map((entry) => (entry.closedAt === null ? `open ${Date.now() - entry.at} ms` : `ended after ${entry.closedAt - entry.at} ms`)).join(", ")})` : ""}`,
    stop: () => {
      clearInterval(timer);
      relay?.close();
      for (const socket of sockets) socket.destroy();
      try {
        rmSync(real, { force: true });
      } catch {
        /* best-effort */
      }
    },
  };
}

// ── the daemon's side of every connection (sprint 697), and what a gate does there (sprint 704) ──

/** A record of a launch's trace, as a gate reads it from `main.jsonl` or `server.jsonl`. */
export interface TraceRecord {
  name: string;
  wall: string;
  payload: Record<string, unknown>;
}

/** Sprints 713 to 717: the records of the last launch's trace named `names`. The service host
 *  reports the file service's tags (the watch's, the read group's, the listing group's, the diff
 *  group's, the search group's) and main writes them, so they are in `main.jsonl`; the daemon
 *  writes the same tags for a request it answers itself, in `server.jsonl`. A gate that reads one
 *  of them reads both files, in the order written (wall time; a file's own records keep their
 *  order). */
export function fileServiceRecords(launch: Launch, names: readonly Signal[]): TraceRecord[] {
  const traces = join(launch.state, "electron", "logs", "traces");
  const boot = readdirSync(traces).sort().pop() as string;
  const wanted = new Set<string>(names.map(String));
  return ["server.jsonl", "main.jsonl"]
    .flatMap((file) =>
      readFileSync(join(traces, boot, file), "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as TraceRecord),
    )
    .filter((record) => wanted.has(record.name))
    .sort((left, right) => Date.parse(left.wall) - Date.parse(right.wall));
}
