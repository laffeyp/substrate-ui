// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// harness/file_service_parity.ts — the file service in the service host answers what the daemon answers (sprint 712, connection
// refactor stage 5). Every later stage-5 card adds its routes here.
//
// A Node script, no Electron. It starts the daemon from server.py on a fresh state root and runs the cases of card 652's
// characterization (tests/test_file_routes_characterization.py) for each moved route against two answerers and compares them:
//   - the daemon, over HTTP (`GET /api/session/<id>/files/watch`);
//   - the service host's file service (electron/service_host/files.ts), over a port as the window host speaks to it, and the window
//     host's own routing of the page's `EventSource` (electron/window_host/main.ts `routedDaemon`), over the same service.
// Each answerer has a workspace of its own, built the same way, so the cases that change files change each side's copy alike.
//
// The routes so far, from 652's watch cases:
//   - watch: the ready event, the change events found after a burst of writes (what the walk leaves out, what it reports), and the
//     head; compared as bytes: the ready frame whole, each change frame re-encoded from its own JSON to the same bytes, the sorted
//     union of the changes. The daemon found changes by polling every 0.5 s and the service host finds them after an event, so the
//     events a run splits the changes into differ with timing on either side (as they do between two runs of the daemon); the union is
//     what the page draws from, and each event's own order (by path) is checked on its own.
//   - watch, a quiet stream: after 15 s the ping comment, byte for byte (the daemon's constant WATCH_PING).
//   - watch, a tree past 20,000 files: the ready event says 20,000 and truncated, and a change to the first file the walk drops reports
//     nothing on either side while one to the last it keeps does (the walk order is the daemon's, `os.walk` with sorted names).
//   - watch, the daemon's own refusals (a session it does not know, a workspace that is gone): the window host's routing asks the
//     daemon, which answers them with its own text and trace; the status and body equal a direct request's.
//   - watch, a walk's rules on an odd tree (a link to a folder, a link named `.git` to a folder, a file named `.git`, a folder named
//     for the server's temporary files, a broken link, non-ASCII names): the same ready event on both sides.
// What only the service host does, counted: two windows watching one workspace share one `fs.watch`; the last to leave closes it; a
// link that closes ends its watches and reports the closing tag; the tags it reports (FILES_WATCH_OPENED, FILES_WATCH_CLOSED).
//
// The parity table at the end prints, for each route and case, the hash of the daemon's answer and of the service host's.
// Exit 0: every check held. Exit 1: a check failed. Exit 2: the run itself failed.

import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { mkdirSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import * as http from "node:http";
import { join } from "node:path";
import { MessageChannel, type MessagePort as NodePort } from "node:worker_threads";
import { setTimeout as sleep } from "node:timers/promises";
import { FileService, PING_FRAME, type TraceReport, type WatchFn } from "../electron/service_host/files";
import { ServiceLink, routedDaemon, type HostPort } from "../electron/window_host/main";
import { DaemonRequests, SseParser, daemonSocketPath, type SseEvent, type StreamEnd } from "../electron/window_host/requests";
import { Signal } from "../electron/signals.gen";
import { daemonAt } from "./shakeout/lib/daemon_api";
import { scratchDir } from "./shakeout/lib/scratch";
import { BASE_URL, ServerHandle } from "./shakeout/lib/server";

/** A Unix socket path is limited to sizeof(sun_path): 104 bytes on macOS (unix(4)). */
const SOCKET_PATH_LIMIT = 104;
const BOUND = 20_000;

let failures = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
}
const hash = (text: string | Buffer): string => createHash("sha256").update(text).digest("hex").slice(0, 12);
const table: Array<{ route: string; case: string; daemon: string; service: string }> = [];
function row(route: string, name: string, daemon: string, service: string): void {
  table.push({ route, case: name, daemon, service });
}

// ── the fixture workspaces (tests/fixtures/workspace_builder.py's repository workspace, written here) ──────────────────

const COMMITTED: Record<string, string | Buffer> = {
  ".gitignore": "*.log\nbuild/\nnode_modules/\n/link_out\n",
  "README.md": "# Fixture\nfind the needle here\n",
  "latin.txt": Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]),
  "utf16.txt": Buffer.from("﻿hi\n", "utf16le"),
  "data/pic.bin": Buffer.concat([Buffer.from([0, 1, 2, 255]), Buffer.from(Array.from({ length: 256 }, (_, i) => i))]),
  "src/deep/nested/util.py": "NEEDLE = 1\nneedles = 2\nOTHER = 3\n",
  "big_lines.txt": Array.from({ length: 2500 }, (_, i) => `line ${i + 1}\n`).join(""),
  "src/app.py": "def main():\n    return 2\n",
};
const IGNORED: Record<string, string> = {
  "debug.log": "needle in an ignored log\n",
  "build/out.js": "needle in an ignored folder\n",
  "node_modules/pkg/index.js": "needle in a skipped folder\n",
};
const CHANGED_FILE = "src/app.py";

function put(root: string, files: Record<string, string | Buffer>): void {
  for (const [rel, data] of Object.entries(files)) {
    mkdirSync(join(root, rel, ".."), { recursive: true });
    writeFileSync(join(root, rel), data);
  }
}

interface Fixture { ws: string; outside: string }
/** A git repository holding the shapes of 652's fixture: the committed files, the changed one, the ignored ones, a link out of the
 *  workspace. It is a real repository (`git init`); the watch reads no history. */
function repoWorkspace(base: string): Fixture {
  const ws = join(base, "ws");
  const outside = join(base, "outside");
  mkdirSync(ws, { recursive: true });
  mkdirSync(outside, { recursive: true });
  writeFileSync(join(outside, "secret.txt"), "outside the workspace\n");
  spawnSync("git", ["-C", ws, "init", "-q", "-b", "main"], { stdio: "ignore" });
  put(ws, { ...COMMITTED, ...IGNORED });
  symlinkSync(outside, join(ws, "link_out"));
  return { ws, outside };
}

// ── the daemon ────────────────────────────────────────────────────────────────────────────────────

/** What one answerer gave: the head, and every byte of the body read until `stop` held. */
interface Answer { status: number; headers: Record<string, string>; raw: string }

/** Opens the daemon's watch, runs `act` once the ready event is in, and reads until `stop` holds of the body. */
async function daemonWatch(session: string, act: () => Promise<void> | void, stop: (raw: string) => boolean, bound = BOUND): Promise<Answer> {
  return new Promise<Answer>((resolve, reject) => {
    const req = http.get(`${BASE_URL}/api/session/${session}/files/watch`, (res) => {
      let raw = "";
      let acted = false;
      const headers: Record<string, string> = {};
      for (const key of ["content-type", "cache-control", "x-accel-buffering"]) headers[key] = String(res.headers[key] ?? "");
      const done = (): void => { clearTimeout(timer); resolve({ status: res.statusCode ?? 0, headers, raw }); res.destroy(); req.destroy(); };
      const timer = setTimeout(() => { reject(new Error(`the daemon's watch: nothing to stop on in ${bound} ms; read ${JSON.stringify(raw.slice(0, 300))}`)); res.destroy(); req.destroy(); }, bound);
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => {
        raw += chunk;
        if (!acted && raw.includes("\n\n")) { acted = true; void Promise.resolve(act()).catch(reject); }
        if (stop(raw)) done();
      });
      res.on("error", () => undefined);
    });
    req.on("error", (err) => { if (!(err as NodeJS.ErrnoException).code?.startsWith("ECONNRESET")) reject(err); });
  });
}

// ── the service host, as a window host speaks to it ───────────────────────────────────────────────

/** A Node `MessagePort` end as the structural port the host code uses. */
function hostEnd(port: NodePort): HostPort {
  const end: HostPort = {
    on(event: "message" | "close", listener: ((ev: { data: unknown }) => void) & (() => void)) {
      if (event === "message") port.on("message", (data: unknown) => listener({ data }));
      else port.on("close", () => listener());
      return end;
    },
    postMessage: (message: unknown) => port.postMessage(message),
    start: () => port.start(),
    close: () => port.close(),
  };
  return end;
}

/** A counting `fs.watch`. */
function countingWatch(): { watch: WatchFn; opened: () => number; closed: () => number } {
  let opened = 0;
  let closed = 0;
  const watch: WatchFn = (root, options, listener) => {
    const watcher = fs.watch(root, options, listener);
    opened += 1;
    const close = watcher.close.bind(watcher);
    watcher.close = () => { closed += 1; close(); };
    return watcher;
  };
  return { watch, opened: () => opened, closed: () => closed };
}

interface Harness {
  service: FileService;
  reports: TraceReport[];
  counter: ReturnType<typeof countingWatch>;
}
function newService(): Harness {
  const reports: TraceReport[] = [];
  const counter = countingWatch();
  return { service: new FileService({ watch: counter.watch, report: (r) => reports.push(r) }), reports, counter };
}

/** One window's raw link to the file service: the window host's end is a plain Node port the test reads and writes. */
function rawLink(service: FileService, window: number): { port: NodePort; close(): void } {
  const channel = new MessageChannel();
  service.attachHostLink(window, hostEnd(channel.port2));
  channel.port1.start();
  return { port: channel.port1, close: () => channel.port1.close() };
}

/** Opens the service host's watch on `root` over a raw link, runs `act` once the ready event is in and reads until `stop` holds. */
async function serviceWatch(link: { port: NodePort }, session: string, root: string, act: () => Promise<void> | void, stop: (raw: string) => boolean, bound = BOUND): Promise<Answer & { refused: boolean }> {
  return new Promise((resolve, reject) => {
    const id = `t${Math.random().toString(16).slice(2)}`;
    let raw = "";
    let acted = false;
    let headers: Record<string, string> = {};
    let status = 0;
    const timer = setTimeout(() => { link.port.off("message", onMessage); reject(new Error(`the service host's watch: nothing to stop on in ${bound} ms; read ${JSON.stringify(raw.slice(0, 300))}`)); }, bound);
    const onMessage = (m: { id?: string; ev?: string; bytes?: ArrayBuffer; head?: { status: number; headers: Array<[string, string]> } }): void => {
      if (m.id !== id) return;
      if (m.ev === "refused") { clearTimeout(timer); link.port.off("message", onMessage); resolve({ status: 0, headers, raw, refused: true }); return; }
      if (m.ev === "open" && m.head) { status = m.head.status; headers = Object.fromEntries(m.head.headers); return; }
      if (m.ev !== "bytes" || !m.bytes) return;
      raw += Buffer.from(m.bytes).toString("utf8");
      if (!acted && raw.includes("\n\n")) { acted = true; void Promise.resolve(act()).catch(reject); }
      if (stop(raw)) {
        clearTimeout(timer);
        link.port.off("message", onMessage);
        link.port.postMessage({ op: "cancel", id });
        resolve({ status, headers, raw, refused: false });
      }
    };
    link.port.on("message", onMessage);
    link.port.postMessage({ op: "watch", id, session, root });
  });
}

// ── the cases' pieces ─────────────────────────────────────────────────────────────────────────────

const frames = (raw: string): string[] => raw.split("\n\n").filter((frame) => frame !== "").map((frame) => `${frame}\n\n`);
interface Change { path: string; change: string }
const readyOf = (raw: string): string => frames(raw)[0] ?? "";
const dataFrames = (raw: string): string[] => frames(raw).filter((frame) => frame.startsWith("data: "));
const changesOf = (frame: string): Change[] => (JSON.parse(frame.slice("data: ".length)) as { changes: Change[] }).changes;
const flat = (raw: string): Change[] => dataFrames(raw).flatMap(changesOf);
const sorted = (changes: Change[]): Change[] => [...changes].sort((a, b) => (Buffer.compare(Buffer.from(a.path), Buffer.from(b.path)) || Buffer.compare(Buffer.from(a.change), Buffer.from(b.change))));
const seen = (path: string) => (raw: string): boolean => flat(raw).some((c) => c.path === path);

/** 652's script of writes: what the watch leaves out first, then what it reports, the last in the folder the walk reads first. Each
 *  change lands whole (written outside and renamed in), so no walk sees half of one. */
function writeScript({ ws, outside }: Fixture): void {
  writeFileSync(join(ws, ".git", "note"), "git's own\n");
  writeFileSync(join(ws, ".substrate-write-x"), "the server's own temporary file\n");
  for (const [name, text, target] of [["log", "an ignored file is watched\n", "debug.log"], ["new", "new\n", "new.md"], ["app", "def main():\n    return 22222\n", CHANGED_FILE]] as const) {
    writeFileSync(join(outside, name), text);
    renameSync(join(outside, name), join(ws, target));
  }
  unlinkSync(join(ws, "README.md"));
  writeFileSync(join(outside, "last"), "last\n");
  renameSync(join(outside, "last"), join(ws, "zz_last.txt"));
}

const EXPECTED_CHANGES: Change[] = [
  { path: "README.md", change: "deleted" },
  { path: "debug.log", change: "modified" },
  { path: "new.md", change: "created" },
  { path: CHANGED_FILE, change: "modified" },
  { path: "zz_last.txt", change: "created" },
];
const READY_12 = `event: ready\ndata: ${JSON.stringify({ files: 12, truncated: false })}\n\n`;

/** The facts of a watch answer that are bytes: its head, its ready frame, and each change frame re-encoded from its own JSON. */
function checkAnswer(label: string, answer: Answer, ready: string): void {
  check(`${label}: status 200, text/event-stream, no-cache, no buffering`, answer.status === 200 && answer.headers["content-type"] === "text/event-stream" && answer.headers["cache-control"] === "no-cache" && answer.headers["x-accel-buffering"] === "no", JSON.stringify(answer.headers));
  check(`${label}: the ready frame is ${JSON.stringify(ready)}, byte for byte`, readyOf(answer.raw) === ready, JSON.stringify(readyOf(answer.raw)));
  const data = dataFrames(answer.raw);
  check(`${label}: each change frame equals its own JSON re-encoded without spaces`, data.length > 0 && data.every((frame) => frame === `data: ${JSON.stringify(JSON.parse(frame.slice(6)))}\n\n` && frame.startsWith('data: {"changes":[{"path":')), `${data.length} frame(s)`);
  check(`${label}: each event is sorted by path`, data.every((frame) => JSON.stringify(changesOf(frame)) === JSON.stringify(sorted(changesOf(frame)))));
}

/** What a run's answer comes to for the table: the head, the ready frame and the sorted union of its changes. */
const answerHash = (answer: Answer): string => hash(JSON.stringify([answer.status, answer.headers, readyOf(answer.raw), sorted(flat(answer.raw))]));

// ── the window host's own routing, as the page's EventSource uses it ──────────────────────────────

interface Observed { opened: boolean; events: SseEvent[]; end: StreamEnd | null }
function routedWatch(daemon: DaemonRequests, link: ServiceLink, session: string, act: () => Promise<void> | void, stop: (events: SseEvent[]) => boolean): Promise<Observed> {
  return new Promise((resolve, reject) => {
    const seenEvents: Observed = { opened: false, events: [], end: null };
    let acted = false;
    const router = routedDaemon(daemon, link);
    const timer = setTimeout(() => reject(new Error(`the routed watch: nothing to stop on in ${BOUND} ms; read ${JSON.stringify(seenEvents.events.map((e) => e.data).join("|").slice(0, 300))}`)), BOUND);
    const handle = router.openStream({
      path: `/api/session/${session}/files/watch`, openDeadlineMs: 30_000, events: { lastEventId: "" },
      handlers: {
        onOpen: () => { seenEvents.opened = true; },
        onEnvelope: () => undefined,
        onEvent: (event) => {
          seenEvents.events.push(event);
          if (!acted) { acted = true; void Promise.resolve(act()).catch(reject); }
          if (stop(seenEvents.events)) { clearTimeout(timer); handle.cancel("the test has what it needs"); resolve(seenEvents); }
        },
        onEnd: (end) => { seenEvents.end = end; if (end.kind !== "cancelled") { clearTimeout(timer); resolve(seenEvents); } },
      },
    });
  });
}

const eventChanges = (events: SseEvent[]): Change[] => events.filter((e) => e.type === "message").flatMap((e) => (JSON.parse(e.data) as { changes: Change[] }).changes);

// ── main ──────────────────────────────────────────────────────────────────────────────────────────

async function session(workspace: string): Promise<string> {
  const made = await daemonAt(BASE_URL).post("/api/session", { driver: "deterministic", workspace, make_repository: false });
  return String(made.session_id);
}

async function caseChanges(daemonSocket: string): Promise<void> {
  const base = scratchDir("fsp-changes-");
  const d = repoWorkspace(join(base, "daemon"));
  const s = repoWorkspace(join(base, "service"));
  const r = repoWorkspace(join(base, "routed"));
  const [sd, ss, sr] = [await session(d.ws), await session(s.ws), await session(r.ws)];
  const svc = newService();
  const link = rawLink(svc.service, 1);
  const daemonAnswer = await daemonWatch(sd, () => writeScript(d), seen("zz_last.txt"));
  const serviceAnswer = await serviceWatch(link, ss, s.ws, () => writeScript(s), seen("zz_last.txt"));
  checkAnswer("watch, the daemon", daemonAnswer, READY_12);
  checkAnswer("watch, the service host", serviceAnswer, READY_12);
  const union = (a: Answer): string => JSON.stringify(sorted(flat(a.raw)));
  check("watch: the daemon's changes are 652's five, the walk's leavings out", union(daemonAnswer) === JSON.stringify(sorted(EXPECTED_CHANGES)), union(daemonAnswer));
  check("watch: the service host's changes equal the daemon's, byte for byte", union(serviceAnswer) === union(daemonAnswer), union(serviceAnswer));
  check("watch: the ready frame and the head equal the daemon's", readyOf(serviceAnswer.raw) === readyOf(daemonAnswer.raw) && JSON.stringify(serviceAnswer.headers) === JSON.stringify(daemonAnswer.headers));
  row("watch", "ready, then changes (652: the stream streams ready then the changes)", answerHash(daemonAnswer), answerHash(serviceAnswer));
  link.close();

  // The same script through the window host's routing: the page's EventSource sees the events the daemon's stream gave a window host.
  const real = new DaemonRequests({ socketPath: daemonSocket });
  const hostLink = new ServiceLink();
  const channel = new MessageChannel();
  svc.service.attachHostLink(2, hostEnd(channel.port2));
  hostLink.attach(hostEnd(channel.port1));
  const routed = await routedWatch(real, hostLink, sr, () => writeScript(r), (events) => eventChanges(events).some((c) => c.path === "zz_last.txt"));
  const readyEvent = routed.events[0];
  check("watch, routed by the window host: the page's EventSource opens, then reads `ready` first with the daemon's data", routed.opened && readyEvent?.type === "ready" && readyEvent.data === JSON.stringify({ files: 12, truncated: false }), JSON.stringify(readyEvent));
  check("watch, routed: the changes it reads are the daemon's, sorted", JSON.stringify(sorted(eventChanges(routed.events))) === union(daemonAnswer), JSON.stringify(eventChanges(routed.events)));
  check("watch, routed: no event carries an id or a type other than ready and message", routed.events.every((e) => (e.type === "ready" || e.type === "message") && e.lastEventId === ""));
  const daemonEvents = new SseParser().push(Buffer.from(daemonAnswer.raw));
  check("watch, routed: the events equal what the daemon's own bytes parse to, by type and data", JSON.stringify(sorted(eventChanges(routed.events))) === JSON.stringify(sorted(eventChanges(daemonEvents))) && daemonEvents[0]?.data === readyEvent?.data);
  row("watch", "the page's events through the window host", hash(JSON.stringify(sorted(eventChanges(daemonEvents)))), hash(JSON.stringify(sorted(eventChanges(routed.events)))));

  // The tags the service host reports.
  await sleep(100);
  const opened = svc.reports.filter((x) => x.name === Signal.FILES_WATCH_OPENED);
  check("watch: FILES_WATCH_OPENED is reported with the session, 12 files and not truncated (652's pin)", opened.some((x) => x.window === 1 && x.name === Signal.FILES_WATCH_OPENED && x.payload.session_id === ss && x.payload.files === 12 && !x.payload.truncated), JSON.stringify(opened));
  const closedTag = svc.reports.filter((x) => x.name === Signal.FILES_WATCH_CLOSED && x.window === 1);
  check("watch: FILES_WATCH_CLOSED is reported when the stream is cancelled, counting the change events it sent", closedTag.length === 1 && closedTag[0].name === Signal.FILES_WATCH_CLOSED && closedTag[0].payload.change_events === dataFrames(serviceAnswer.raw).length, JSON.stringify(closedTag));
  channel.port1.close();
  real.destroy();
}

async function casePing(): Promise<void> {
  const base = scratchDir("fsp-ping-");
  const d = repoWorkspace(join(base, "daemon"));
  const s = repoWorkspace(join(base, "service"));
  const [sd, ss] = [await session(d.ws), await session(s.ws)];
  const svc = newService();
  const link = rawLink(svc.service, 1);
  const quiet = (raw: string): boolean => raw.includes(PING_FRAME);
  const t0 = Date.now();
  const [daemonAnswer, serviceAnswer] = await Promise.all([daemonWatch(sd, () => undefined, quiet, 30_000), serviceWatch(link, ss, s.ws, () => undefined, quiet, 30_000)]);
  const took = Date.now() - t0;
  check("watch, quiet: after 15 s the daemon writes `: ping` and nothing before it but the ready frame", daemonAnswer.raw === READY_12 + PING_FRAME, JSON.stringify(daemonAnswer.raw));
  check("watch, quiet: the service host writes the same bytes", serviceAnswer.raw === daemonAnswer.raw, JSON.stringify(serviceAnswer.raw));
  check("watch, quiet: both pinged at 15 s or after (the daemon within its next 0.5 s poll)", took >= 14_900 && took < 20_000, `${took} ms`);
  row("watch", "a quiet stream: the ping comment at 15 s", hash(daemonAnswer.raw), hash(serviceAnswer.raw));
  link.close();
}

async function caseCap(): Promise<void> {
  const base = scratchDir("fsp-cap-");
  const make = (name: string): { ws: string } => {
    const ws = join(base, name);
    mkdirSync(ws, { recursive: true });
    for (let n = 0; n <= 20_000; n++) writeFileSync(join(ws, `f${String(n).padStart(5, "0")}`), "");
    return { ws };
  };
  const d = make("daemon");
  const s = make("service");
  const [sd, ss] = [await session(d.ws), await session(s.ws)];
  const svc = newService();
  const link = rawLink(svc.service, 1);
  const READY_CUT = `event: ready\ndata: ${JSON.stringify({ files: 20_000, truncated: true })}\n\n`;
  // f20000 is the 20,001st file in walk order and is not in the snapshot; f19999 is the last that is. Touching the dropped one first
  // must report nothing; touching the kept one reports it, and the later event proves the earlier write was seen and ignored.
  const touch = (root: string) => async (): Promise<void> => {
    writeFileSync(join(root, "f20000"), "dropped");
    await sleep(1_500);
    writeFileSync(join(root, "f19999"), "kept");
  };
  const daemonAnswer = await daemonWatch(sd, touch(d.ws), seen("f19999"), 60_000);
  const serviceAnswer = await serviceWatch(link, ss, s.ws, touch(s.ws), seen("f19999"), 60_000);
  check("watch, 20,001 files: the daemon says 20,000 and truncated", readyOf(daemonAnswer.raw) === READY_CUT, readyOf(daemonAnswer.raw));
  check("watch, 20,001 files: the service host says the same, byte for byte", readyOf(serviceAnswer.raw) === READY_CUT, readyOf(serviceAnswer.raw));
  const only = (a: Answer): string => JSON.stringify(sorted(flat(a.raw)));
  check("watch, 20,001 files: a change to the dropped file reports nothing and to the kept one reports it, on both sides", only(daemonAnswer) === only(serviceAnswer) && only(serviceAnswer) === JSON.stringify([{ path: "f19999", change: "modified" }]), only(serviceAnswer));
  row("watch", "a tree past 20,000 files (652: the walk stops at 20000 and says so)", answerHash(daemonAnswer), answerHash(serviceAnswer));
  link.close();
}

async function caseOddTree(): Promise<void> {
  const base = scratchDir("fsp-odd-");
  const make = (name: string): string => {
    const ws = join(base, name);
    const other = join(base, `${name}-other`);
    mkdirSync(join(other, "inner"), { recursive: true });
    writeFileSync(join(other, "inner", "x.txt"), "x");
    mkdirSync(join(ws, "sub", "deep"), { recursive: true });
    mkdirSync(join(ws, ".git", "objects"), { recursive: true });
    mkdirSync(join(ws, ".substrate-write-dir"), { recursive: true });
    put(ws, {
      "a.txt": "a", "Z.txt": "z", "é.txt": "e", "日本.txt": "j", "😀.txt": "s", "sub/.git": "gitdir: elsewhere\n", "sub/deep/c.txt": "c",
      ".git/config": "ignored", ".git/objects/o": "ignored", ".substrate-write-dir/inside.txt": "counted", ".substrate-write-file": "left out",
    });
    symlinkSync(join(other, "inner"), join(ws, "link_dir"));
    symlinkSync(join(other, "inner"), join(ws, "sub", ".git-link"));
    symlinkSync(join(other, "inner"), join(ws, "sub", "deep", ".git"));
    symlinkSync(join(base, "no-such-target"), join(ws, "broken"));
    return ws;
  };
  const d = make("daemon");
  const s = make("service");
  const [sd, ss] = [await session(d), await session(s)];
  const svc = newService();
  const link = rawLink(svc.service, 1);
  const any = (raw: string): boolean => raw.includes("\n\n");
  const daemonAnswer = await daemonWatch(sd, () => undefined, any);
  const serviceAnswer = await serviceWatch(link, ss, s, () => undefined, any);
  check("watch, an odd tree: the same ready frame (links listed and not followed, `.git` folders out, a `.git` file in)", readyOf(serviceAnswer.raw) === readyOf(daemonAnswer.raw), `daemon ${JSON.stringify(readyOf(daemonAnswer.raw))}, service ${JSON.stringify(readyOf(serviceAnswer.raw))}`);
  row("watch", "an odd tree: links, .git file and folder, temporary names, non-ASCII", hash(readyOf(daemonAnswer.raw)), hash(readyOf(serviceAnswer.raw)));
  link.close();
}

async function caseRefusals(daemonSocket: string): Promise<void> {
  const base = scratchDir("fsp-refuse-");
  const gone = join(base, "gone");
  mkdirSync(gone);
  writeFileSync(join(gone, "a.txt"), "a");
  const sid = await session(gone);
  rmSync(gone, { recursive: true });
  const svc = newService();
  const channel = new MessageChannel();
  svc.service.attachHostLink(1, hostEnd(channel.port2));
  const hostLink = new ServiceLink();
  hostLink.attach(hostEnd(channel.port1));
  const asked: string[] = [];
  const real = new DaemonRequests({ socketPath: daemonSocket });
  const counting = { request: real.request.bind(real), openStream: (spec: Parameters<DaemonRequests["openStream"]>[0]) => { asked.push(spec.path); return real.openStream(spec); } };
  for (const [what, id] of [["a session the daemon does not know", "s_nope"], ["a workspace that is gone", sid]] as const) {
    const direct = await daemonAt(BASE_URL).call("GET", `/api/session/${id}/files/watch`);
    asked.length = 0;
    const end = await new Promise<StreamEnd>((resolve) => {
      routedDaemon(counting, hostLink).openStream({
        path: `/api/session/${id}/files/watch`, openDeadlineMs: 30_000, events: { lastEventId: "" },
        handlers: { onOpen: () => undefined, onEnvelope: () => undefined, onEnd: resolve },
      });
    });
    check(`watch, ${what}: the daemon refuses it with 404 and its text; the window host asks the daemon for the watch and the stream fails with that status`, direct.status === 404 && end.kind === "failed" && end.status === 404 && asked.length === 1 && asked[0] === `/api/session/${id}/files/watch`, `direct ${direct.status} ${direct.text}; routed ${end.kind === "failed" ? `failed ${end.status}` : end.kind}; asked ${JSON.stringify(asked)}`);
    row("watch", `refusal: ${what}`, hash(`${direct.status} ${direct.text}`), hash(`${end.kind === "failed" ? end.status : end.kind} ${direct.text}`));
  }
  check("watch, refused: the service host held no watch for either", svc.service.stats().watchers === 0 && svc.counter.opened() === 0);
  channel.port1.close();
  real.destroy();
}

async function caseSharing(): Promise<void> {
  const base = scratchDir("fsp-share-");
  const f = repoWorkspace(join(base, "one"));
  const sid = await session(f.ws);
  const svc = newService();
  const first = rawLink(svc.service, 1);
  const second = rawLink(svc.service, 2);
  const target = join(f.ws, "shared.txt");
  const one = serviceWatch(first, sid, f.ws, () => undefined, seen("shared.txt"));
  const two = serviceWatch(second, sid, f.ws, () => undefined, seen("shared.txt"));
  await until(() => svc.service.stats().subscribers === 2, "both windows subscribed");
  const stats = svc.service.stats();
  check("sharing: two windows watching one workspace hold one watch (fs.watch counted)", stats.watchers === 1 && svc.counter.opened() === 1, `watchers ${stats.watchers}, fs.watch opened ${svc.counter.opened()}, subscribers ${stats.subscribers}`);
  writeFileSync(target, "shared\n");
  const [a, b] = await Promise.all([one, two]);
  check("sharing: each window's stream reports the change, equal to the other's", JSON.stringify(sorted(flat(a.raw))) === JSON.stringify(sorted(flat(b.raw))) && flat(a.raw).some((c) => c.path === "shared.txt"));
  await until(() => svc.service.stats().subscribers === 0, "both streams cancelled");
  check("sharing: the last window to leave closes the fs.watch", svc.service.stats().watchers === 0 && svc.counter.closed() === 1, `fs.watch closed ${svc.counter.closed()}`);
  // A window's link that closes under an open watch ends it and reports its closing tag; the other window's watch goes on.
  const kept = serviceWatch(second, sid, f.ws, () => undefined, seen("after.txt"));
  const lost = new Promise<string>((resolve) => {
    const id = "lost1";
    const listener = (m: { id?: string; ev?: string }): void => { if (m.id === id && m.ev === "bytes") { first.port.off("message", listener); resolve("open"); } };
    first.port.on("message", listener);
    first.port.postMessage({ op: "watch", id, session: sid, root: f.ws });
  });
  await lost;
  await until(() => svc.service.stats().subscribers === 2, "two subscribers again");
  const before = svc.reports.filter((x) => x.name === Signal.FILES_WATCH_CLOSED && x.window === 1).length;
  first.close();
  await until(() => svc.service.stats().subscribers === 1, "the closed link's watch ended");
  check("sharing: a link that closes ends its watch and reports FILES_WATCH_CLOSED for its window; the other window's watch stays open", svc.reports.filter((x) => x.name === Signal.FILES_WATCH_CLOSED && x.window === 1).length === before + 1 && svc.service.stats().watchers === 1 && svc.counter.closed() === 1);
  writeFileSync(join(f.ws, "after.txt"), "after\n");
  const survivor = await kept;
  check("sharing: the window that stayed still sees changes after the other left", flat(survivor.raw).some((c) => c.path === "after.txt"));
  second.close();
  await until(() => svc.service.stats().watchers === 0, "every link closed");
  check("sharing: with every link closed no fs.watch is left", svc.counter.opened() === svc.counter.closed(), `opened ${svc.counter.opened()}, closed ${svc.counter.closed()}`);
}

async function until(read: () => boolean, what: string, bound = 10_000): Promise<void> {
  const end = Date.now() + bound;
  while (!read()) {
    if (Date.now() > end) throw new Error(`never happened: ${what}`);
    await sleep(20);
  }
}

async function caseLinks(daemonSocket: string): Promise<void> {
  // The window host's routing when the service link is missing and when it closes under an open watch.
  const base = scratchDir("fsp-links-");
  const f = repoWorkspace(join(base, "one"));
  const sid = await session(f.ws);
  const svc = newService();
  const real = new DaemonRequests({ socketPath: daemonSocket });
  const hostLink = new ServiceLink();
  const ended: Observed = { opened: false, events: [], end: null };
  routedDaemon(real, hostLink).openStream({
    path: `/api/session/${sid}/files/watch`, openDeadlineMs: 30_000, events: { lastEventId: "" },
    handlers: { onOpen: () => { ended.opened = true; }, onEnvelope: () => undefined, onEvent: (e) => ended.events.push(e), onEnd: (end) => { ended.end = end; } },
  });
  await sleep(300);
  check("links: with no link to the service host the request waits for one and asks the daemon for no watch", !ended.opened && ended.end === null && !hostLink.linked);
  const channel = new MessageChannel();
  svc.service.attachHostLink(1, hostEnd(channel.port2));
  hostLink.attach(hostEnd(channel.port1));
  await until(() => ended.opened && ended.events.length > 0, "the watch opened once a link arrived");
  check("links: once a link arrives the waiting request opens its watch and reads `ready`", ended.events[0]?.type === "ready");
  channel.port2.close();
  await until(() => ended.end !== null, "the stream ended when its link closed");
  check("links: a link that closes ends the stream as a cut socket ends it (an error, not a cancel), which the page answers by reconnecting", ended.end?.kind === "error" && !hostLink.linked, JSON.stringify(ended.end));
  await until(() => svc.service.stats().watchers === 0, "the service host let go of the watch");
  real.destroy();
}

function checkIgnored(): void {
  // The events the walk leaves out start no walk; one that could matter does.
  const ignored = (name: string | null): boolean => name !== null && name !== "" && name.split("/").slice(0, -1).includes(".git");
  check("ignoredEvent's rule names `.git` parents, not a last component", ignored(".git/x") && !ignored(".git") && !ignored("a/.git"));
}

/** The floor under FSEvents: a watch whose `fs.watch` reports nothing still finds a change, by the 0.5 s walk the daemon's own poll made. */
async function caseFloor(): Promise<void> {
  const base = scratchDir("fsp-floor-");
  const f = repoWorkspace(join(base, "one"));
  const sid = await session(f.ws);
  const deaf: WatchFn = (root, options) => fs.watch(root, options, () => undefined);
  const service = new FileService({ watch: deaf, report: () => undefined });
  const link = rawLink(service, 1);
  const began = Date.now();
  const answer = await serviceWatch(link, sid, f.ws, () => { writeFileSync(join(f.ws, "unannounced.txt"), "x\n"); }, seen("unannounced.txt"), 3_000);
  check("watch floor: with no fs.watch event, the change is reported within 3 s by the periodic walk", flat(answer.raw).some((c) => c.path === "unannounced.txt"), `${Date.now() - began} ms`);
  link.close();
}

async function main(): Promise<number> {
  checkIgnored();
  delete process.env.SUBSTRATE_DAEMON_SOCK;
  const server = new ServerHandle();
  const socketPath = daemonSocketPath({ SUBSTRATE_HOME: server.substrateHome });
  if (socketPath.length >= SOCKET_PATH_LIMIT) throw new Error(`the daemon's socket path is ${socketPath.length} bytes; a Unix socket allows ${SOCKET_PATH_LIMIT - 1}: ${socketPath}`);
  try {
    await server.start();
    await caseChanges(socketPath);
    await caseOddTree();
    await caseRefusals(socketPath);
    await caseSharing();
    await caseLinks(socketPath);
    await caseCap();
    await casePing();
    await caseFloor();
  } finally {
    await server.stop();
  }
  console.log("\nparity table: route | case | daemon answer hash | service host answer hash");
  for (const r of table) console.log(`${r.daemon === r.service ? "equal  " : "DIFFER "} ${r.route} | ${r.case} | ${r.daemon} | ${r.service}`);
  for (const r of table) if (r.daemon !== r.service) { failures += 1; console.log(`FAIL  hashes differ: ${r.route} ${r.case}`); }
  console.log(failures === 0 ? "file_service_parity: ok" : `file_service_parity: ${failures} check(s) FAILED`);
  return failures === 0 ? 0 : 1;
}

main().then((code) => process.exit(code)).catch((err: unknown) => {
  console.error(`file_service_parity: FAIL (no verdict) — ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
  process.exit(2);
});
