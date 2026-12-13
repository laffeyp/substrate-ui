// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// harness/golden_master.ts — the Golden Master of the envelopes a pane receives (sprint 651).
//
// What it records: for each committed harness record
// (harness/fixtures/golden_master/records/<name>/), everything the pane's SubstrateClient hands its
// StreamHandlers, in order, for the two calls the controller makes: `streamRecord(sessionId, -1)`
// (RunController.attachStream) and `streamRecordByPath(recordRoot, -1)`
// (RunController.attachRecordRoot). The client is the real ElectronSubstrateClient running in a
// real Electron window over the pane's port to its window host; a recording wrapper sits between it
// and the controller and copies each callback: open, each envelope as the client parsed it (seq,
// kind, payload, and the rest of the frame), then close or error. STREAM_ATTACHED
// and STREAM_CLOSED / STREAM_RECONNECTING in the window's signal buffer bound each capture.
//
// Modes:
//   --capture   write the committed records (a fresh set of the harness's own sessions, written by
//               the kernel through a throwaway server), then observe them and write one capture per
//               record.
//   --compare   install the committed records in a fresh app state, observe, and compare each
//               stream with its capture. Exit 0: identical. Exit 1: the first differing event is
//               named by record, stream, event index and seq. Exit 2: the run itself failed (no
//               verdict).
//   --dir <path>  read and write the fixtures there instead of harness/fixtures/golden_master/
//                 (the planted-alteration check edits a copy).
//
// Later stages run the same observation against a pane whose client is the record host's and
// compare.

import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { crc32 } from "node:zlib";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { Signal } from "../web/vocabulary/signals.gen";
import { launchArgs, type Launch } from "./library/launch";
import { waitForApp, waitForExpression } from "./library/window_reading";
import { scratchDir } from "./library/scratch_folders";
import { ServerHandle } from "./flows/test_server";
import { isEventFile } from "./library/record_reading";

const REPO = join(__dirname, "..");
const DEFAULT_DIR = join(__dirname, "fixtures", "golden_master");
/** Stands for the app state root inside a committed session manifest. */
const HOME_TOKEN = "$HOME";

type StreamEvent =
  | { event: "open" }
  | { event: "envelope"; envelope: Record<string, unknown> }
  | { event: "close" }
  | { event: "error" };

interface Streams {
  session: StreamEvent[];
  by_path: StreamEvent[];
}
interface Capture {
  record: string;
  streams: Streams;
}

interface SessionManifest {
  session_id: string;
  record_root: string;
  workspace: string;
  [key: string]: unknown;
}

// ── records
// ───────────────────────────────────────────────────────────────────────────────────────

const recordsDir = (dir: string) => join(dir, "records");

function recordNames(dir: string): string[] {
  return existsSync(recordsDir(dir)) ? readdirSync(recordsDir(dir)).sort() : [];
}

/** RFC 8785 canonical JSON, the encoding the record layer frames (kernel `kernel/log/framing.py`).
 *  The keys sort by UTF-16 code unit, which is the order JavaScript's default sort gives. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const keys = Object.keys(value).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** A frame line as the record layer writes it: the envelope without `crc`, canonical, with the
 *  crc32 of those bytes (8 lowercase hex digits) spliced in first. */
function sealFrame(envelope: Record<string, unknown>): string {
  const rest = Object.fromEntries(Object.entries(envelope).filter(([key]) => key !== "crc"));
  const body = canonicalJson(rest);
  return `{"crc":"${(crc32(body) >>> 0).toString(16).padStart(8, "0")}",${body.slice(1)}`;
}

/** Rewrites strings in a record's event file and seals each frame again. The harness's own sessions
 *  carry paths of the machine that wrote them (the kernel's prompt files, the scratch state root);
 *  a committed record names none. Every line is first sealed unchanged and must equal itself, which
 *  proves `sealFrame` writes the record layer's bytes. Content hashes inside payloads stay those of
 *  the original text. */
function scrubSegment(text: string, scrubs: [string, string][]): string {
  return text
    .split("\n")
    .map((line) => {
      if (!line) return line;
      const envelope = JSON.parse(line) as Record<string, unknown>;
      if (sealFrame(envelope) !== line)
        throw new Error(`sealFrame does not reproduce seq ${String(envelope.seq)}'s frame`);
      const edited = scrubs.reduce((acc, [from, to]) => acc.split(from).join(to), line);
      return edited === line ? line : sealFrame(JSON.parse(edited) as Record<string, unknown>);
    })
    .join("\n");
}

/** Save one finished session out of a state root as a committed record: its manifest with the state
 *  root replaced by a token, and the record's event files and manifest. `scrubs` rewrite machine
 *  paths. */
function saveRecord(
  state: string,
  sessionId: string,
  name: string,
  dir: string,
  scrubs: [string, string][] = [],
): void {
  const source = join(state, "sessions", sessionId);
  const target = join(recordsDir(dir), name);
  mkdirSync(join(target, "record"), { recursive: true });
  const manifest = readFileSync(join(source, "manifest.json"), "utf8")
    .split(state)
    .join(HOME_TOKEN);
  writeFileSync(join(target, "session.json"), manifest);
  for (const file of readdirSync(join(source, "record"))) {
    if (!isEventFile(file) && file !== "manifest.json") continue;
    const text = readFileSync(join(source, "record", file), "utf8");
    writeFileSync(
      join(target, "record", file),
      isEventFile(file) && scrubs.length ? scrubSegment(text, scrubs) : text,
    );
  }
  const left = readdirSync(join(target, "record"))
    .map((file) => readFileSync(join(target, "record", file), "utf8"))
    .join("")
    .match(/\/(Users|private|var\/folders)\/[^"\\]*/);
  if (left) throw new Error(`record ${name} still names a machine path: ${left[0]}`);
}

/** Put the committed records into a state root the way the kernel left them: a session directory
 *  each, its manifest pointing at this state root, an empty workspace. */
function installRecords(state: string, dir: string): Record<string, SessionManifest> {
  const out: Record<string, SessionManifest> = {};
  for (const name of recordNames(dir)) {
    const source = join(recordsDir(dir), name);
    const manifest = JSON.parse(
      readFileSync(join(source, "session.json"), "utf8").split(HOME_TOKEN).join(state),
    ) as SessionManifest;
    const target = join(state, "sessions", manifest.session_id);
    mkdirSync(manifest.workspace, { recursive: true });
    cpSync(join(source, "record"), join(target, "record"), { recursive: true });
    writeFileSync(join(target, "manifest.json"), JSON.stringify(manifest, null, 2));
    out[name] = manifest;
  }
  return out;
}

/** The two sessions both_session_shapes writes: a record from before vocabulary v0.3 and one after.
 */
function writeShapes(state: string, dir: string): void {
  const ids = JSON.parse(
    execFileSync(
      "uv",
      [
        "run",
        "--project",
        "../substrate",
        "python",
        "harness/shakeout/fixtures/write_session_shapes.py",
      ],
      {
        cwd: REPO,
        env: { ...process.env, SUBSTRATE_HOME: state },
        encoding: "utf8",
      },
    )
      .trim()
      .split("\n")
      .pop()!,
  ) as { old: string; new: string };
  saveRecord(state, ids.old, "shape-old", dir);
  saveRecord(state, ids.new, "shape-new", dir);
}

/** The workspace and tool-call script of the scripted session: a read, a write, two short bash
 *  calls and one that streams 60 lines over time (the kernel's bash tool writes one ToolProgress
 *  per line while the command runs). Small on purpose: the long-session gate's 25,000-line script
 *  is 18 MB as a capture. */
function buildScript(root: string): { workspace: string; script: [string, string[]][] } {
  const workspace = join(root, "gate-ws");
  mkdirSync(workspace, { recursive: true });
  writeFileSync(join(workspace, "sample.py"), "def hello():\n    return 'world'\n");
  writeFileSync(join(workspace, "data.json"), JSON.stringify({ gate: true, n: 651 }));
  const stream =
    'seq 1 60 | awk \'{ printf "line %03d: ", $1; for (i=0;i<6;i++) printf "abcdefghij"; print ""; if ($1 % 6 == 0) { fflush(); system("sleep 0.12") } }\'';
  return {
    workspace,
    script: [
      ["read_file", ["sample.py"]],
      ["write_file", ["output.txt", "golden master wrote this file\n"]],
      ["bash", ["cat data.json"]],
      ["bash", [stream]],
      ["bash", ["echo done"]],
    ],
  };
}

/** A session on the deterministic driver with a script of real tool calls (reads, a write, bash, a
 *  bash that streams), one turn, then ended: the record the daemon itself writes for a pane's
 *  session. */
async function writeScripted(dir: string): Promise<void> {
  const server = new ServerHandle();
  try {
    await server.start();
    const { workspace, script } = buildScript(server.substrateHome);
    const post = (path: string, body: unknown) =>
      fetch(server.baseUrl + path, {
        method: "POST",
        headers: { Origin: server.baseUrl, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    const made = await post("/api/session", {
      driver: "deterministic",
      name: "golden-master-scripted",
      workspace,
      make_repository: false,
      driver_params: { script },
    });
    if (!made.ok) throw new Error(`POST /api/session: HTTP ${made.status} ${await made.text()}`);
    const { session_id: sessionId } = (await made.json()) as { session_id: string };
    const turn = await post(`/api/session/${sessionId}/turn`, { text: "run the script" });
    if (!turn.ok) throw new Error(`POST turn: HTTP ${turn.status} ${await turn.text()}`);
    const ended = await post(`/api/session/${sessionId}/end`, { reason: "golden_master_done" });
    if (!ended.ok) throw new Error(`POST end: HTTP ${ended.status} ${await ended.text()}`);
    await server.stop();
    const home = server.substrateHome;
    // The scratch state root appears as typed and as macOS resolves it; the kernel's folder is
    // where its prompt files live.
    const kernel = join(REPO, "..", "substrate");
    const scrubs: [string, string][] = [
      [realpathSync(home), "/golden-master-home"],
      [home, "/golden-master-home"],
      [realpathSync(kernel), "/kernel"],
      [kernel, "/kernel"],
    ];
    saveRecord(home, sessionId, "scripted-session", dir, scrubs);
  } finally {
    await server.stop();
  }
}

// ── observation
// ───────────────────────────────────────────────────────────────────────────────────

/** Installs the recording wrapper on pane 1's client. A plain string: tsx wraps named functions in
 *  a `__name` helper the page lacks. `window.__gm.logs` gets one entry per stream the controller
 *  opens. */
const WRAP = `(function () {
  var registry = window.__vm;
  var makeClient = registry.deps.makeClient;
  window.__gm = { logs: [] };
  function wrap(real, method) {
    return function (id, since, handlers) {
      var log = { method: method, id: id, since: since, events: [], done: false };
      window.__gm.logs.push(log);
      var stop = function () {};
      var end = function (event, call) {
        log.events.push({ event: event });
        log.done = true;
        if (call) call();
        stop();
      };
      stop = real[method](id, since, {
        onOpen: function () { log.events.push({ event: "open" }); if (handlers.onOpen) handlers.onOpen(); },
        onEnvelope: function (env) { log.events.push({ event: "envelope", envelope: JSON.parse(JSON.stringify(env)) }); handlers.onEnvelope(env); },
        onClose: function () { end("close", handlers.onClose); },
        onError: function (err) { end("error", function () { if (handlers.onError) handlers.onError(err); }); },
      });
      return stop;
    };
  }
  registry.deps.makeClient = function (paneId) {
    var real = makeClient(paneId);
    return { fetchJson: real.fetchJson.bind(real), streamRecord: wrap(real, "streamRecord"), streamRecordByPath: wrap(real, "streamRecordByPath") };
  };
  registry.drop(1);
  registry.spawn(1);
  registry.deps.makeClient = makeClient;
})()`;

interface Observed {
  method: string;
  id: string;
  since: number;
  events: StreamEvent[];
  done: boolean;
}

const LOGS = "window.__gm.logs";
const SIGNALS = "(window.__vmSignals || [])";

async function drain(win: Page): Promise<Observed[]> {
  return win.evaluate<Observed[]>(`${LOGS}.slice()`);
}

/** Waits until the one stream the last attach opened has ended, and returns it. */
async function oneStream(win: Page, label: string): Promise<Observed> {
  await waitForExpression(
    win,
    `${LOGS}.length >= 1 && ${LOGS}.every(function (l) { return l.done; })`,
    { timeout: 30_000 },
  ).catch(() => {
    throw new Error(`${label}: the stream did not end within 30 s`);
  });
  // A second stream means the controller reconnected; the capture would no longer be one stream.
  const logs = await drain(win);
  if (logs.length !== 1)
    throw new Error(
      `${label}: the controller opened ${logs.length} streams, expected one (a reconnect)`,
    );
  await win.evaluate(`${LOGS}.length = 0`);
  return logs[0];
}

const seen = (win: Page, name: Signal, key: string, id: string) =>
  win.evaluate<number>(
    `${SIGNALS}.filter(function (s) { return s.name === ${JSON.stringify(name)} && s.payload.${key} === ${JSON.stringify(id)}; }).length`,
  );

/** STREAM_ATTACHED fired once for the stream's id and its terminal signal once, and the stream's
 *  own first event is `open`: the bounds of the capture. */
async function checkBounds(
  win: Page,
  label: string,
  observed: Observed,
  key: string,
  terminal: Signal,
): Promise<void> {
  const attached = await seen(win, Signal.STREAM_ATTACHED, key, observed.id);
  const ended = await seen(win, terminal, key, observed.id);
  if (attached !== 1)
    throw new Error(
      `${label}: STREAM_ATTACHED fired ${attached} times for ${observed.id}, expected 1`,
    );
  if (ended !== 1)
    throw new Error(`${label}: ${terminal} fired ${ended} times for ${observed.id}, expected 1`);
  if (observed.events[0]?.event !== "open")
    throw new Error(
      `${label}: the stream's first event is ${JSON.stringify(observed.events[0])}, expected open`,
    );
}

async function observeRecord(win: Page, name: string, manifest: SessionManifest): Promise<Streams> {
  await win.evaluate(`${LOGS}.length = 0`);
  await win.evaluate(`window.__vm.get(1).attachExisting(${JSON.stringify(manifest.session_id)})`);
  const session = await oneStream(win, `${name} session stream`);
  await checkBounds(win, `${name} session stream`, session, "session_id", Signal.STREAM_CLOSED);
  await win.evaluate(
    `window.__vm.get(1).attachRecordRoot(${JSON.stringify(manifest.record_root)}, "run")`,
  );
  const byPath = await oneStream(win, `${name} by-path stream`);
  // The by-path route sends no `end` event, so the stream's socket closes and EventSource reports
  // an error: the pane draws STREAM_RECONNECTING, not STREAM_CLOSED
  // (daemon/sessions/routes_events.py record_events_by_path).
  const terminal =
    byPath.events[byPath.events.length - 1].event === "close"
      ? Signal.STREAM_CLOSED
      : Signal.STREAM_RECONNECTING;
  await checkBounds(win, `${name} by-path stream`, byPath, "record_root", terminal);
  return { session: session.events, by_path: byPath.events };
}

/** Launch the app on a fresh state holding the committed records and read what pane 1 receives. */
async function observe(dir: string): Promise<Record<string, Streams>> {
  const launch: Launch = launchArgs();
  const manifests = installRecords(launch.state, dir);
  const app: ElectronApplication = await electron.launch({ ...launch.options, timeout: 60_000 });
  const out: Record<string, Streams> = {};
  let failed = false;
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await waitForExpression(win, "window.__vm.get(1) != null", { timeout: 15_000 });
    await win.evaluate(WRAP);
    for (const [name, manifest] of Object.entries(manifests))
      out[name] = await observeRecord(win, name, manifest);
  } catch (err) {
    failed = true;
    throw err;
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup({ keep: failed });
  }
  return out;
}

// ── capture files and comparison
// ──────────────────────────────────────────────────────────────────

const captureFile = (dir: string, name: string) => join(dir, `${name}.json`);

/** One event per line, so a capture's diff names the envelope that changed. */
function renderCapture(capture: Capture): string {
  const lines = (events: StreamEvent[]) =>
    events.map((event) => `    ${JSON.stringify(event)}`).join(",\n");
  return `{\n  "record": ${JSON.stringify(capture.record)},\n  "streams": {\n    "session": [\n${lines(capture.streams.session)}\n    ],\n    "by_path": [\n${lines(capture.streams.by_path)}\n    ]\n  }\n}\n`;
}

const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, item: unknown) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([left], [right]) => (left < right ? -1 : 1)))
      : item,
  );

const seqOf = (event: StreamEvent | undefined): string =>
  event?.event === "envelope"
    ? `seq ${String(event.envelope.seq)} kind ${String(event.envelope.kind)}`
    : "no envelope";

/** The field of the envelope that differs first, in the envelope's own key order. */
function differingField(want: Record<string, unknown>, got: Record<string, unknown>): string {
  for (const key of new Set([...Object.keys(want), ...Object.keys(got)])) {
    if (canonical(want[key]) === canonical(got[key])) continue;
    const inner =
      want[key] && got[key] && typeof want[key] === "object" && typeof got[key] === "object"
        ? differingField(want[key] as Record<string, unknown>, got[key] as Record<string, unknown>)
        : "";
    return inner ? `${key}.${inner}` : key;
  }
  return "";
}

/** The first difference between two event lists, or null. */
function firstDifference(want: StreamEvent[], got: StreamEvent[]): string | null {
  const shared = Math.min(want.length, got.length);
  for (let index = 0; index < shared; index++) {
    if (canonical(want[index]) === canonical(got[index])) continue;
    const [left, right] = [want[index], got[index]];
    if (left.event === "envelope" && right.event === "envelope") {
      return `event #${index}, ${seqOf(left)}: the ${differingField(left.envelope, right.envelope)} differs\n    want ${JSON.stringify(left)}\n    got  ${JSON.stringify(right)}`;
    }
    return `event #${index}: want ${JSON.stringify(left)}, got ${JSON.stringify(right)}`;
  }
  if (want.length === got.length) return null;
  const longer = want.length > got.length ? "want has" : "got has";
  const extra = (want.length > got.length ? want : got)[shared];
  return `event #${shared}: ${longer} more events (${want.length} wanted, ${got.length} got); the first extra is ${seqOf(extra)} (${extra.event})`;
}

function compareAll(dir: string, observed: Record<string, Streams>): string[] {
  const failures: string[] = [];
  const names = recordNames(dir);
  for (const name of names) {
    const capture = JSON.parse(readFileSync(captureFile(dir, name), "utf8")) as Capture;
    for (const stream of ["session", "by_path"] as const) {
      const difference = firstDifference(capture.streams[stream], observed[name][stream]);
      if (difference) failures.push(`record ${name}, ${stream} stream, ${difference}`);
    }
  }
  return failures;
}

function report(observed: Record<string, Streams>): string {
  return Object.entries(observed)
    .map(([name, streams]) => {
      const count = (events: StreamEvent[]) =>
        `${events.filter((event) => event.event === "envelope").length} envelopes, ends ${events[events.length - 1].event}`;
      return `  ${name}: session ${count(streams.session)}; by_path ${count(streams.by_path)}`;
    })
    .join("\n");
}

// ── main
// ──────────────────────────────────────────────────────────────────────────────────────────

async function capture(dir: string): Promise<number> {
  const state = scratchDir("golden-master-records-");
  mkdirSync(recordsDir(dir), { recursive: true });
  writeShapes(state, dir);
  await writeScripted(dir);
  const observed = await observe(dir);
  for (const [name, streams] of Object.entries(observed))
    writeFileSync(captureFile(dir, name), renderCapture({ record: name, streams }));
  console.log(
    `golden_master: captured ${Object.keys(observed).length} records into ${dir}\n${report(observed)}`,
  );
  return 0;
}

async function compare(dir: string): Promise<number> {
  if (recordNames(dir).length === 0)
    throw new Error(`no committed records under ${recordsDir(dir)}; run --capture first`);
  const observed = await observe(dir);
  const failures = compareAll(dir, observed);
  if (failures.length === 0) {
    console.log(
      `golden_master: ok — ${Object.keys(observed).length} records, every stream identical to its capture\n${report(observed)}`,
    );
    return 0;
  }
  console.error(`golden_master: DIFFERS — ${failures.length} stream(s)`);
  for (const line of failures) console.error(`  ${line}`);
  return 1;
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const at = args.indexOf("--dir");
  const dir = at >= 0 ? args[at + 1] : DEFAULT_DIR;
  if (args.includes("--capture")) return capture(dir);
  if (args.includes("--compare")) return compare(dir);
  throw new Error("usage: golden_master.ts --capture | --compare [--dir <path>]");
}

main()
  .then((code) => process.exit(code))
  .catch((err: unknown) => {
    console.error(
      `golden_master: FAIL (no verdict) — ${err instanceof Error ? err.message : String(err)}`,
    );
    process.exit(2);
  });
