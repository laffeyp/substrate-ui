// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The short requests the bars and pages make, with the pool full (sprint 672; connection-architecture refactor, stage 1;
// inventory rows C02, C04, C05, C07, C08, C10, C19, C21, C22, C23, C24, C26, C27, C28, C29, D19). Each is one request a
// person causes from a bar, a page, a key or a link, and no gate sends any of them while connections are busy:
// controls_mid_session, the escape_* family, assay_page, studio_page, records_* and electron_deeplink run on an idle app.
//
// What it drives, in one Electron window from source, against the real daemon (the deterministic driver; the roster is the
// offline one): pane 1 and pane 2 stay unbound with their loaders settled (a new pane loads its roster when it is made, so a
// pane made once the pool is full could not list a model at all); PANES (default 6) session panes, in panes 3 and up, stream
// turns as card 657 builds them (lib/window_load.ts STREAM_COMMAND), so the six connections are held. Then, one trigger each,
// from the surface that sends it:
//   C07  pane 1's picker: a typed folder, the deterministic row, guidance, length, tone (the tone pick binds the pane and
//        records the folder: POST /api/workspaces).
//   C10  the first message in pane 1: POST /api/session.
//   C24  /length, /tone, /guidance, /handoff typed in pane 3's bar: PATCH /api/session/<id>.
//   C26, C27  /think on: GET then PATCH /api/session/<id>.
//   C28  /name: PATCH /api/session/<id>.
//   C02  /list, and the Records page opening: GET /api/session (the Records page also reads C06).
//   D19  a substrate://session/ link into pane 2, sent as the OS sends it (app.emit("open-url")): GET /api/session/<id>.
//   C08  the Records page's workspace row expanded: GET /api/sessions/by-workspace.
//   C04, C05  the Assay page: the page draws a constant and sends nothing (web/app/AssayPage.tsx); nothing in web/ calls
//        loadAssays or loadAssayReport, so the gate opens the page and checks that no /api/assay request leaves it, then calls
//        the two controller methods through window.__vm, the only caller there is.
//   C21, C22, C23  the Studio page's validate and build buttons: POST /api/validate, then POST /api/validate and POST /api/build.
//        The page is inert (its body takes no pointer: web/app/StudioPage.tsx), so the gate dispatches each button's own click in
//        the page, as the card says a gutter's interception is handled elsewhere (cards 670, 671).
//   C29  Escape in pane 3 while its turn runs: POST .../interrupt.
//   C19  /exit in pane 3: POST .../end.
// The last two free connections (a cancelled turn's held POST, an ended session's stream), so they run after every other row, with
// the pool still full for all of them.
//
// What it measures, each request named: the trigger, the pool's occupancy when it was sent (streams open, turn POSTs held, other
// requests pending, and Chromium's connections to the daemon by lsof), the time from the action to the request's answer, and the time
// from the action to the window showing the result (a transcript row, a bound pane, a drawn row, the Studio's output line).
// Bounds: 5 s each, 10 s for the Studio build (the route launches the topology). A request that never answers is named, with its age.
//
// Both turn modes, as in cards 657, 664, 669, 670 and 671: CONTROLS_TURNS=node (default) starts each streaming turn from this
// process, a request outside the window's pool; CONTROLS_TURNS=window sends it from the pane's input bar, so each running turn's POST
// holds a connection beside its stream. Exit 0 pass, 1 a bound missed with requests pending, 2 a failure with nothing pending.
// T4 (electron/invariants.ts) breaks for a pane that is behind and draws nothing for 1 s; every T4 is counted and reported, and any
// other INVARIANT_BROKEN fails the run (exit 2 when nothing else did), as cards 670 and 671 do.
//
// PANES runs 1 to 6 (the window holds eight panes: PANES + the two unbound ones). When the gate passes it says so and runs itself at the
// larger PANES to name the smallest at which it fails; CONTROLS_SWEEP=1 runs it at 1 to 6 and names the smallest that fails.
// Drivers are lib/window_load.ts, shared with connection_budget.ts, four_windows_load.ts, write_rate.ts, fanout_and_polls.ts and
// signin_load.ts. SHAKEOUT_APP=<Substrate.app> runs the bundle. It joins gates:electron at milestone 1.
//
// Sprint 688: `SubstrateClient.fetchJson` goes over the pane's port to its window host, so the C rows' requests no longer appear in the
// page's network (the page sends none; the host's connection to the daemon is not Chromium's). The gate reads them at the pane's client
// instead: setUp wraps `fetchJson` on the client's prototype (every pane's client shares it) to report each call, when it was made and
// when its promise settled, to this process (`hostCalls`). A row's request is the call a pane's controller made; its answer is the
// promise settling, which is when the controller has the answer. The page's own `daemonFetch` rows (D19) are still read from its network.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { _electron as electron, type ElectronApplication, type Locator, type Page } from "playwright";
import { PaneDrawnConnection, Signal } from "../../web/vm/signals.gen";
import { forEachJsonlLine, launchArgs, waitForApp, windowRecords, type Launch, type WindowRecord } from "./lib/electron";
import {
  ATTACH_BOUND, POLL_MS, READ_BOUND, Network, Steps, chromiumConnections, createSession, focusPane, isTurnPost, paneState, sendFromPane,
  sessionApi, sleep, smallWorkspace, splitPane, startAttach, until, type Session, type Tracked, type TurnStart,
} from "./lib/window_load";

const PANES = Number(process.env.PANES ?? 6);
const TURNS = (process.env.CONTROLS_TURNS ?? "node") as TurnStart;
const MAX_PANES = 8;
const OPEN_PANE = 1;
const LINK_PANE = 2;
const CONTROL_PANE = 3;
const FIRST_STREAM_PANE = 3;
const BOUND = 5_000;
const BUILD_BOUND = 10_000;
const MAX_LISTED = 20;

const net = new Network();

/** The calls the panes' controllers made through `fetchJson`, read at the client (sprint 688), shaped as the page's requests are so the
 *  rows read both alike: `type` is `fetch`, `tResponse` and `tEnd` are when the call's promise settled. */
const hostCalls: Tracked[] = [];
const allTracked = (): Tracked[] => [...net.tracked, ...hostCalls];
const pendingAll = (): Tracked[] => allTracked().filter((entry) => entry.tResponse === null && entry.tEnd === null);

/** Wraps `fetchJson` on the prototype every pane's client shares and reports each call to `__hostFetchNote`, which `exposeHostCalls`
 *  binds. Pane 1's loaders at boot ran before the wrapper, as they ran before `net.watch`. */
const HOST_CALLS_SCRIPT = `(function () {
  var proto = Object.getPrototypeOf(window.__vm.get(1).client);
  if (proto.__noted) return null;
  proto.__noted = true;
  var original = proto.fetchJson;
  var seq = 0;
  proto.fetchJson = function (path, opts) {
    var id = ++seq;
    window.__hostFetchNote("sent", id, (opts && opts.method) || "GET", String(path), Date.now());
    var settled = function () { window.__hostFetchNote("answered", id, "", "", Date.now()); };
    var result = original.call(this, path, opts);
    result.then(settled, settled);
    return result;
  };
  return null;
})()`;

async function exposeHostCalls(win: Page): Promise<void> {
  const byId = new Map<number, Tracked>();
  await win.exposeFunction("__hostFetchNote", (phase: string, id: number, method: string, path: string, t: number) => {
    if (phase === "sent") {
      const entry: Tracked = { win: 1, method, path, type: "fetch", t0: t, tResponse: null, tEnd: null, streamsInWindow: net.streamsOpen(1).length, streamsTotal: net.streamsOpen().length };
      byId.set(id, entry);
      hostCalls.push(entry);
    } else {
      const entry = byId.get(id);
      if (entry) { entry.tResponse = t; entry.tEnd = t; }
    }
  });
  await win.evaluate(HOST_CALLS_SCRIPT);
}

const waitingLines = () => pendingAll().map((entry) => `${isTurnPost(entry) ? "HELD " : ""}${entry.method} ${entry.path} (${entry.type}), ${isTurnPost(entry) ? "held" : "pending"} ${Date.now() - entry.t0} ms`);
const steps = new Steps(undefined, waitingLines);

// ── the pool ──────────────────────────────────────────────────────────────────────────────────────

let port = "";
const occupancyLog: string[] = [];
let peakOccupied = 0;

/** The pool of six, as the window sees it and as the operating system does, as one line. */
function poolLine(): string {
  const open = net.streamsOpen(1).length;
  const waitingStreams = net.pendingNow(1).filter((entry) => entry.type === "eventsource").length;
  const held = net.heldTurns(1).length;
  const other = net.pendingNow(1).filter((entry) => entry.type !== "eventsource" && !isTurnPost(entry)).length;
  const inHost = hostCalls.filter((entry) => entry.tResponse === null).length;
  const connections = chromiumConnections(port);
  peakOccupied = Math.max(peakOccupied, connections);
  return `${open} streams open, ${waitingStreams} waiting for a connection, ${held} turn POST(s) held, ${other} other request(s) pending; ${inHost} fetchJson call(s) pending in the window host; Chromium holds ${connections} connection(s) to the daemon (the pool is six)`;
}

// ── the rows ──────────────────────────────────────────────────────────────────────────────────────

interface RowSpec {
  /** The inventory row, and what the action is when a row has several (`C24 /length`). */
  id: string;
  request: string;
  trigger: string;
  bound: number;
  match: (entry: Tracked) => boolean;
  /** The row's verdict needs the window to have shown the result; false when the answer is all the surface offers. */
  shown: boolean;
}

interface Probe { t0: number; pool: string; note?: string }

const rowLines: string[] = [];
const rowIds = new Set<string>();
/** Each row's action start and bound, by row id: the trace's tags are judged against them. */
const rowClock = new Map<string, { t0: number; bound: number }>();

/** The pool line, then the clock: the clock starts when the action does. */
function begin(): Probe {
  const pool = poolLine();
  return { t0: Date.now(), pool };
}

/** Polls `read` every 50 ms until it holds or `bound` ms have passed since `t0`; the ms from `t0`, or null. */
async function shownWithin(bound: number, t0: number, read: () => Promise<boolean>): Promise<number | null> {
  while (Date.now() - t0 <= bound) {
    if (await read().catch(() => false)) return Date.now() - t0;
    await sleep(POLL_MS);
  }
  return null;
}

const sentSince = (spec: RowSpec, probe: Probe): Tracked | undefined =>
  allTracked().find((entry) => entry.win === 1 && entry.t0 >= probe.t0 && spec.match(entry));

/** What the run found of one request: when it was sent, how long it took to answer, how old it is if it has not. */
interface Found { entry: Tracked | undefined; sentMs: number | null; answeredMs: number | null; age: number | null }

function found(spec: RowSpec, probe: Probe): Found {
  const entry = sentSince(spec, probe);
  const answered = entry !== undefined && entry.tResponse !== null;
  return {
    entry,
    sentMs: entry ? entry.t0 - probe.t0 : null,
    answeredMs: entry && answered ? (entry.tResponse as number) - probe.t0 : null,
    age: entry && !answered ? Date.now() - entry.t0 : null,
  };
}

const sentText = (f: Found) => (f.entry ? `sent +${f.sentMs} ms` : "never sent");
const shownText = (spec: RowSpec, shownMs: number | null) => (!spec.shown ? "answer only" : shownMs === null ? "not shown within the bound" : `shown ${shownMs} ms`);
const answerText = (f: Found) => (f.answeredMs !== null ? `answered ${f.answeredMs} ms` : f.entry ? `never answered (pending ${f.age} ms)` : "no answer");

/** The verdict's reason, in the order the faults can happen: never sent, never answered, answered but not shown, in time. */
function whyOf(spec: RowSpec, f: Found, timed: number | null, note: string): string {
  const tail = note ? ` (${note})` : "";
  if (!f.entry) return `${spec.request} was never sent${tail}`;
  if (f.answeredMs === null) return `${spec.request} had no answer after ${f.age} ms`;
  if (timed === null) return `${spec.request} answered in ${f.answeredMs} ms and the window did not show it within the bound${tail}`;
  return `${spec.request} took ${timed} ms${tail}`;
}

/** One row's line and verdict. `shownMs` is the window's showing, null when it did not within the bound; `note` is what the run found. */
function record(spec: RowSpec, probe: Probe, shownMs: number | null, note = ""): void {
  rowIds.add(spec.id.split(" ")[0]);
  rowClock.set(spec.id, { t0: probe.t0, bound: spec.bound });
  const f = found(spec, probe);
  const line = `${spec.id} | ${spec.request} | ${spec.trigger} | pool: ${probe.pool} | ${sentText(f)} | ${answerText(f)} | ${shownText(spec, shownMs)}${note ? ` | ${note}` : ""}`;
  rowLines.push(line);
  console.log(`controls_load: ${line}`);
  const timed = spec.shown ? shownMs : f.answeredMs;
  const ok = f.entry !== undefined && f.answeredMs !== null && timed !== null && timed <= spec.bound;
  steps.verdicts.push({ name: `${spec.id}: ${spec.request} from ${spec.trigger}`, bound: spec.bound, ms: timed ?? spec.bound, ok, why: whyOf(spec, f, timed, note), streams: "", ...(ok ? {} : { pending: waitingLines() }) });
}

/** A row whose trigger could not be reached: the verdict is a miss that says why. */
function unreached(spec: RowSpec, probe: Probe, why: string): void { record(spec, probe, null, why); }

/** Runs one action; a throw is a row that missed, with the error as its note. */
async function row(spec: RowSpec, act: (probe: Probe) => Promise<number | null>): Promise<void> {
  const probe = begin();
  let shown: number | null = null;
  let note = "";
  try {
    shown = await act(probe);
  } catch (err) {
    note = (err as Error).message.split("\n")[0];
  }
  record(spec, probe, shown, [note, probe.note].filter(Boolean).join("; "));
}

const idOf = (win: Page, pane: number) => paneState(win, pane).then((state) => state?.sessionId ?? "");

// ── reading the window ────────────────────────────────────────────────────────────────────────────

/** True when pane `pane`'s transcript holds a row of `kind` whose text starts with `prefix`, appended after `since` rows existed. */
const hasRow = (win: Page, pane: number, kind: string, prefix: string, skip: number) => win.evaluate<boolean>(`(function () {
  var c = window.__vm.get(${pane});
  if (!c) return false;
  var rows = c.snapshot().transcript.filter(function (r) { return r.kind === ${JSON.stringify(kind)} && String(r.text || "").indexOf(${JSON.stringify(prefix)}) === 0; });
  return rows.length > ${skip};
})()`);

const countRows = (win: Page, pane: number, kind: string, prefix: string) => win.evaluate<number>(`(function () {
  var c = window.__vm.get(${pane});
  if (!c) return 0;
  return c.snapshot().transcript.filter(function (r) { return r.kind === ${JSON.stringify(kind)} && String(r.text || "").indexOf(${JSON.stringify(prefix)}) === 0; }).length;
})()`);

/** Types a line into pane `pane`'s input bar as a person does; where the bar is not drawn (eight panes in the window), the controller's own
 *  `submitLine`, which the bar calls. Returns which, for the row's note. */
async function typeLine(win: Page, pane: number, text: string): Promise<string> {
  try {
    await sendFromPane(win, pane, text);
    return "";
  } catch {
    await win.evaluate(`(function () { void window.__vm.get(${pane}).submitLine(${JSON.stringify(text)}); return null; })()`);
    return "typed through submitLine, the bar's own route, because the bar was not drawn";
  }
}

const domClick = (target: Locator) => target.evaluate((element) => { (element as HTMLElement).click(); });

/** The element's own click, in the page: a span of the top bar by its label, or one of a page by its text. */
async function clickText(win: Page, within: string, label: string): Promise<void> {
  const found = await win.evaluate<boolean>(`(function () {
    var root = document.querySelector(${JSON.stringify(within)});
    if (!root) return false;
    var hit = Array.prototype.slice.call(root.querySelectorAll('span')).filter(function (e) { return e.textContent === ${JSON.stringify(label)}; })[0];
    if (!hit) return false;
    hit.click();
    return true;
  })()`);
  if (!found) throw new Error(`no "${label}" in ${within}`);
}

// ── the set-up ────────────────────────────────────────────────────────────────────────────────────

interface Rig { app: ElectronApplication; win: Page; api: Session; sessions: string[]; target: string; workspace: string }

/** The session panes, in panes FIRST_STREAM_PANE and up, one stream each, then every session's turn running. lib/window_load.ts
 *  startStreams numbers its panes from 1, and here panes 1 and 2 are the unbound ones, made before the pool fills. */
async function streamPanes(win: Page, api: Session, sessions: string[]): Promise<void> {
  for (let index = 0; index < sessions.length; index++) {
    const pane = FIRST_STREAM_PANE + index;
    await splitPane(win, pane);
    await startAttach(win, pane, sessions[index]);
    await steps.step(`pane ${pane} stream attached`, ATTACH_BOUND, async () => {
      await until(`pane ${pane} connected`, ATTACH_BOUND, () => paneState(win, pane), (state) => state?.sessionId === sessions[index] && state.connection === String(PaneDrawnConnection.CONNECTED));
    });
  }
  const panes = sessions.map((_, index) => FIRST_STREAM_PANE + index);
  const before = await Promise.all(panes.map((pane) => paneState(win, pane)));
  if (TURNS === "node") {
    // POST /turn answers when the turn parks, which is after the five minutes the script runs: not awaited.
    for (const id of sessions) void api.post(`/api/session/${id}/turn`, { text: "run the script" }).catch(() => undefined);
  } else {
    for (const pane of panes) await steps.step(`pane ${pane} sends its message`, READ_BOUND, () => sendFromPane(win, pane, "run the script"));
  }
  for (const [index, pane] of panes.entries()) {
    await steps.step(`pane ${pane} receives its streaming turn`, ATTACH_BOUND, async () => {
      await until(`pane ${pane} envelopes grow`, ATTACH_BOUND, () => paneState(win, pane), (state) => (state?.envelopes ?? 0) >= (before[index]?.envelopes ?? 0) + 5);
    });
  }
}

/** How many times the window's GET of `route` has been answered since the network was watched. */
const loadersSettled = (route: string) => Promise.resolve(allTracked().filter((entry) => entry.method === "GET" && entry.path.split("?")[0] === route && entry.tResponse !== null).length);

async function setUp(app: ElectronApplication): Promise<Rig> {
  const win = await app.firstWindow({ timeout: 30_000 });
  await waitForApp(win);
  win.setDefaultTimeout(10_000);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setContentSize(1512, 945); });
  const origin = new URL(win.url()).origin;
  port = new URL(origin).port;
  net.watch(win, origin, 1);
  await exposeHostCalls(win);
  const api = sessionApi(origin);
  // Pane 1's loaders ran at boot, before the page's network was watched; its roster's arrival is the window's own signal. Pane 2's run
  // after `net.watch`, so each of its three requests is seen to answer.
  await win.waitForFunction(() => ((window as unknown as { __vmSignals?: { name: string }[] }).__vmSignals ?? []).some((signal) => signal.name === "DRIVER_ROSTER_LOADED"), undefined, { timeout: 30_000 });
  await splitPane(win, LINK_PANE);
  for (const route of ["/api/models", "/api/bundles", "/api/workspaces"]) {
    await until(`pane ${LINK_PANE}'s ${route} answered`, ATTACH_BOUND, () => loadersSettled(route), (answered) => answered >= 1);
  }
  // The Records page and the recents leave out $TMPDIR paths (server.py _is_temp_workspace), so the folder the picker arms and the link's
  // target runs in is under the repo's git-ignored gate scratch folder, as records_workspace_box.ts does; it is removed when the run ends.
  const workspace = join(__dirname, ".scratch", `controls-ws-${process.pid}`);
  mkdirSync(workspace, { recursive: true });
  writeFileSync(join(workspace, "note.txt"), "the workspace the picker arms\n");
  const sessions = await Promise.all(Array.from({ length: PANES }, (_, index) => createSession(api, `controls-${index + 1}`, smallWorkspace(`controls${index + 1}`), true)));
  // The link's target: an idle session in the workspace pane 1 will arm, so the Records page lists it.
  const target = await createSession(api, "controls-link-target", workspace, false);
  await streamPanes(win, api, sessions);
  return { app, win, api, sessions, target, workspace };
}

// ── what a person does ────────────────────────────────────────────────────────────────────────────

const C07: RowSpec = { id: "C07", request: "POST /api/workspaces", trigger: "the picker's tone pick, with a typed folder", bound: BOUND, shown: true, match: (e) => e.method === "POST" && e.path === "/api/workspaces" };
const C10: RowSpec = { id: "C10", request: "POST /api/session", trigger: "the first message in an unbound pane", bound: BOUND, shown: true, match: (e) => e.method === "POST" && e.path === "/api/session" };

/** In pane 1: the typed folder, the deterministic row, guidance, length; the clock starts at the tone click, the pick that binds the pane
 *  and records the folder. */
async function armFolder(rig: Rig): Promise<void> {
  const { win, workspace } = rig;
  const inPane = (selector: string) => win.locator(`[data-pane="${OPEN_PANE}"] ${selector}`);
  const name = basename(workspace);
  const pickTone = await (async (): Promise<Locator | null> => {
    try {
      await focusPane(win, OPEN_PANE);
      const path = inPane(`[data-ws-input="${OPEN_PANE}"]`);
      await path.click();
      await path.fill(workspace);
      await win.keyboard.press("Enter");
      await inPane('[data-model-half][data-armed="1"]').first().waitFor({ state: "visible" });
      await domClick(inPane('[data-model-row="deterministic"] > span').first());
      await inPane('[data-guidance-half] [data-guidance-row="auto"][data-lit="1"]').first().waitFor({ state: "visible" });
      await domClick(inPane('[data-guidance-row="auto"]').first());
      await inPane('[data-length-half] [data-length-row="normal"][data-lit="1"]').first().waitFor({ state: "visible" });
      await domClick(inPane('[data-length-row="normal"]').first());
      await inPane('[data-tone-half] [data-tone-row="neutral"][data-lit="1"]').first().waitFor({ state: "visible" });
      return inPane('[data-tone-row="neutral"]').first();
    } catch (err) {
      steps.verdicts.push({ name: "pane 1's picker reached the tone line", bound: BOUND, ms: BOUND, ok: false, why: (err as Error).message.split("\n")[0], streams: "", pending: waitingLines() });
      return null;
    }
  })();
  const recentPaths = () => win.evaluate<string[]>(`window.__vm.get(${OPEN_PANE}).snapshot().recentWorkspaces.map(function (r) { return String(r.path); })`);
  const recents = async () => (await recentPaths()).some((path) => path.includes(name));
  if (!pickTone) { unreached(C07, begin(), "the picker did not reach the tone line"); return; }
  await row(C07, async (probe) => {
    await domClick(pickTone);
    const shown = await shownWithin(C07.bound, probe.t0, recents);
    if (shown === null) probe.note = `pane ${OPEN_PANE}'s recents then: ${JSON.stringify(await recentPaths())}`;
    return shown;
  });
}

/** The first message in pane 1: openSession posts /api/session; the window shows it when the pane holds the session. */
async function firstMessage(rig: Rig): Promise<void> {
  const { win } = rig;
  await row(C10, async (probe) => {
    await sendFromPane(win, OPEN_PANE, "hello");
    return shownWithin(C10.bound, probe.t0, async () => (await idOf(win, OPEN_PANE)) !== "");
  });
}

/** The slash commands that change a bar's control, in pane 3: each a PATCH. */
async function controls(rig: Rig): Promise<void> {
  const { win } = rig;
  const sid = encodeURIComponent(await idOf(win, CONTROL_PANE));
  const patch = (e: Tracked) => e.method === "PATCH" && e.path === `/api/session/${sid}`;
  await focusPane(win, CONTROL_PANE).catch(() => undefined);
  for (const [field, value] of [["length", "terse"], ["tone", "blunt"], ["guidance", "low"], ["handoff", "eager"]] as const) {
    const spec: RowSpec = { id: `C24 /${field}`, request: "PATCH /api/session/<id>", trigger: `/${field} ${value} typed in pane ${CONTROL_PANE}`, bound: BOUND, shown: true, match: patch };
    await row(spec, async (probe) => {
      const before = await countRows(win, CONTROL_PANE, "ControlSet", `${field} set to ${value}`);
      const how = await typeLine(win, CONTROL_PANE, `/${field} ${value}`);
      const shown = await shownWithin(spec.bound, probe.t0, () => hasRow(win, CONTROL_PANE, "ControlSet", `${field} set to ${value}`, before));
      if (how) rowLines.push(`  (${spec.id}: ${how})`);
      return shown;
    });
  }
  const getSpec: RowSpec = { id: "C26 /think", request: "GET /api/session/<id>", trigger: `/think on typed in pane ${CONTROL_PANE}`, bound: BOUND, shown: false, match: (e) => e.method === "GET" && e.path === `/api/session/${sid}` };
  const putSpec: RowSpec = { id: "C27 /think", request: "PATCH /api/session/<id>", trigger: `/think on typed in pane ${CONTROL_PANE} (after the GET)`, bound: BOUND, shown: true, match: patch };
  const think = begin();
  let thinkShown: number | null = null;
  let thinkNote = "";
  try {
    const before = await countRows(win, CONTROL_PANE, "ControlSet", "think on");
    await typeLine(win, CONTROL_PANE, "/think on");
    thinkShown = await shownWithin(putSpec.bound, think.t0, () => hasRow(win, CONTROL_PANE, "ControlSet", "think on", before));
  } catch (err) { thinkNote = (err as Error).message.split("\n")[0]; }
  record(getSpec, think, null, thinkNote);
  // The PATCH is the second PATCH-shaped request after the four above; the one after the /think line was typed is this one.
  record(putSpec, think, thinkShown, thinkNote);
  const nameSpec: RowSpec = { id: "C28", request: "PATCH /api/session/<id>", trigger: `/name typed in pane ${CONTROL_PANE}`, bound: BOUND, shown: true, match: patch };
  await row(nameSpec, async (probe) => {
    const before = await countRows(win, CONTROL_PANE, "Renamed", "session renamed to");
    await typeLine(win, CONTROL_PANE, "/name controls-gate");
    return shownWithin(nameSpec.bound, probe.t0, () => hasRow(win, CONTROL_PANE, "Renamed", "session renamed to", before));
  });
  const listSpec: RowSpec = { id: "C02 /list", request: "GET /api/session", trigger: `/list typed in pane ${CONTROL_PANE}`, bound: BOUND, shown: true, match: (e) => e.method === "GET" && e.path === "/api/session" };
  await row(listSpec, async (probe) => {
    const before = await countRows(win, CONTROL_PANE, "SlashListed", "");
    await typeLine(win, CONTROL_PANE, "/list");
    return shownWithin(listSpec.bound, probe.t0, () => hasRow(win, CONTROL_PANE, "SlashListed", "", before));
  });
}

/** A `substrate://session/` link, as the OS sends it (main's `open-url`), into pane 2 (unbound, focused by a click): GET /api/session/<id>,
 *  then the attach binds the pane. The clock starts at the link; the click that chooses where it lands comes first. */
async function deepLink(rig: Rig): Promise<void> {
  const { app, win, target } = rig;
  const spec: RowSpec = {
    id: "D19", request: "GET /api/session/<id>", trigger: "a substrate://session/ link", bound: BOUND, shown: true,
    match: (e) => e.method === "GET" && e.path === `/api/session/${encodeURIComponent(target)}`,
  };
  await focusPane(win, LINK_PANE).catch(() => undefined);
  await row(spec, async (probe) => {
    await app.evaluate((m, url) => m.app.emit("open-url", { preventDefault: Boolean }, url), `substrate://session/${target}`);
    return shownWithin(spec.bound, probe.t0, async () => (await idOf(win, LINK_PANE)) === target);
  });
}

/** The Records page: opening it reads the catalog (C02) and the recents (C06); a workspace row expanded reads its sessions (C08). */
async function recordsPage(rig: Rig): Promise<void> {
  const { win, workspace } = rig;
  const name = basename(workspace);
  const rowHas = () => win.evaluate<boolean>(`Array.prototype.slice.call(document.querySelectorAll('[data-records-workspaces] [data-records-lit]')).some(function (e) { return e.textContent.indexOf(${JSON.stringify(name)}) >= 0; })`);
  const live = () => win.evaluate<number>("window.__vm.snapshot().liveSessions.length");
  const catalog: RowSpec = { id: "C02", request: "GET /api/session", trigger: "the Records page opening", bound: BOUND, shown: true, match: (e) => e.method === "GET" && e.path === "/api/session" };
  const probe = begin();
  let opened: number | null = null;
  let sessionsShown: number | null = null;
  let note = "";
  try {
    const before = await live();
    await clickText(win, "[data-top-bar]", "records");
    opened = await shownWithin(BOUND, probe.t0, () => win.evaluate<boolean>("!!document.querySelector('[data-records-column]')"));
    // The catalog holds PANES + 1 sessions the gate made (the streaming ones and the link's target); the boot read, before any, held none.
    sessionsShown = await shownWithin(catalog.bound, probe.t0, async () => (await live()) >= Math.max(before + 1, PANES + 1));
  } catch (err) { note = (err as Error).message.split("\n")[0]; }
  record(catalog, probe, sessionsShown, `the page drew ${opened === null ? "never" : `in ${opened} ms`}${note ? `; ${note}` : ""}`);
  const byWs: RowSpec = { id: "C08", request: "GET /api/sessions/by-workspace", trigger: "a workspace row expanded on the Records page", bound: BOUND, shown: true, match: (e) => e.method === "GET" && e.path.startsWith("/api/sessions/by-workspace") };
  const rowAt = await shownWithin(BOUND, probe.t0, rowHas);
  if (rowAt === null) {
    unreached(byWs, begin(), `the Records page never drew the workspace ${name}: its recents read (GET /api/workspaces, C06) had no answer, so there was no row to expand`);
  } else {
    await row(byWs, async (p) => {
      await win.evaluate(`(function () { var hit = Array.prototype.slice.call(document.querySelectorAll('[data-records-workspaces] [data-records-lit]')).filter(function (e) { return e.textContent.indexOf(${JSON.stringify(name)}) >= 0; })[0]; hit.click(); })()`);
      return shownWithin(byWs.bound, p.t0, () => win.evaluate<boolean>("document.querySelectorAll('[data-records-session]').length > 0"));
    });
  }
  await clickText(win, "[data-top-bar]", "records").catch(() => undefined);
  await shownWithin(BOUND, Date.now(), () => win.evaluate<boolean>("!document.querySelector('[data-records-column]')"));
}

/** The Assay page, which sends nothing, and the controller's two calls, which nothing in web/ makes. */
async function assayPage(rig: Rig): Promise<void> {
  const { win } = rig;
  const probe = begin();
  await win.keyboard.press("Meta+3");
  const drew = await shownWithin(BOUND, probe.t0, () => win.evaluate<boolean>("!!document.querySelector('[data-assays-empty]')"));
  await sleep(500);
  const sent = allTracked().filter((entry) => entry.t0 >= probe.t0 && entry.path.startsWith("/api/assay"));
  console.log(`controls_load: the Assay page drew ${drew === null ? "never" : `in ${drew} ms`} and sent ${sent.length} /api/assay request(s) (web/app/AssayPage.tsx draws a constant; loadAssays and loadAssayReport have no caller under web/)`);
  const listing: RowSpec = { id: "C04", request: "GET /api/assays", trigger: "window.__vm.loadAssays() (the Assay page sends nothing)", bound: BOUND, shown: true, match: (e) => e.method === "GET" && e.path === "/api/assays" };
  const report: RowSpec = { id: "C05", request: "GET /api/assay/<name>", trigger: "window.__vm.loadAssayReport(name) (the Assay page sends nothing)", bound: BOUND, shown: true, match: (e) => e.method === "GET" && e.path.startsWith("/api/assay/") };
  for (const [spec, call, flag] of [[listing, "loadAssays()", "assays"], [report, 'loadAssayReport("controls_gate_none")', "report"]] as const) {
    await row(spec, async (p) => {
      await win.evaluate(`(function () { window.__controls = window.__controls || {}; window.__controls[${JSON.stringify(flag)}] = false; window.__vm.${call}.then(function () { window.__controls[${JSON.stringify(flag)}] = true; }, function () { window.__controls[${JSON.stringify(flag)}] = true; }); return null; })()`);
      return shownWithin(spec.bound, p.t0, () => win.evaluate<boolean>(`window.__controls[${JSON.stringify(flag)}] === true`));
    });
  }
  await win.keyboard.press("Meta+3");
  await shownWithin(BOUND, Date.now(), () => win.evaluate<boolean>("!document.querySelector('[data-assays-empty]')"));
}

const studioOut = (win: Page) => win.evaluate<string>(`(function () {
  var box = Array.prototype.slice.call(document.querySelectorAll('div')).filter(function (d) { return d.firstElementChild && d.firstElementChild.textContent === 'output'; })[0];
  return box ? String(box.textContent).replace(/^output/, '') : '';
})()`);

/** What the Studio's output line says once a request has settled it: not the prompt, and not the "validating…" or "building…" waits. */
const outputPending = (text: string) => text === "" || text.startsWith("author a topology") || text.startsWith("validating") || text.startsWith("building");

/** Rows the run could not exercise, with why: printed, never a verdict (the miss is not the pool's). */
const notExercised = new Map<string, string>();

/** The Studio page's two buttons. The page's body takes no pointer, so the click is the button's own, dispatched in the page. The daemon
 *  routes neither /api/validate nor /api/build (server.py answers 404 "no control endpoint"; BLACKBOARD 2026-12-04, the correction: not
 *  this refactor's work), so the output line shows a refusal. The refusal is the answer the row times: the request left, the daemon answered
 *  it, the window showed it. A build the Studio's own check refuses is never sent, and the C23 row says so. */
async function studioPage(rig: Rig): Promise<void> {
  const { win } = rig;
  await clickText(win, "[data-top-bar]", "studio");
  await shownWithin(BOUND, Date.now(), () => win.evaluate<boolean>("Array.prototype.slice.call(document.querySelectorAll('span')).some(function (e) { return e.textContent === 'validate'; })"));
  const validate: RowSpec = { id: "C21", request: "POST /api/validate", trigger: "the Studio's validate button", bound: BOUND, shown: true, match: (e) => e.method === "POST" && e.path === "/api/validate" };
  await row(validate, async (probe) => {
    await clickText(win, "body", "validate");
    let text = "";
    const shown = await shownWithin(validate.bound, probe.t0, async () => { text = await studioOut(win); return !outputPending(text); });
    probe.note = `the output line reads ${JSON.stringify(text.slice(0, 100))}`;
    return shown;
  });
  const afterValidate = Date.now();
  const check: RowSpec = { id: "C22", request: "POST /api/validate", trigger: "the Studio's build button (the check before the build)", bound: BOUND, shown: false, match: (e) => e.method === "POST" && e.path === "/api/validate" && e.t0 >= afterValidate };
  const build: RowSpec = { id: "C23", request: "POST /api/build", trigger: "the Studio's build button", bound: BUILD_BOUND, shown: true, match: (e) => e.method === "POST" && e.path === "/api/build" };
  const probe = begin();
  let text = "";
  let buildShown: number | null = null;
  let note = "";
  try {
    await clickText(win, "body", "build & launch ▸");
    buildShown = await shownWithin(build.bound, probe.t0, async () => { text = await studioOut(win); return !outputPending(text); });
  } catch (err) { note = (err as Error).message.split("\n")[0]; }
  record(check, probe, null, note);
  if (!sentSince(build, probe) && text.startsWith("build rejected — validate:")) {
    const why = `the Studio's own check was refused first (${JSON.stringify(text.slice(0, 100))}), so no build request leaves the window; the daemon has no route for it`;
    notExercised.set("C23", why);
    rowIds.add("C23");
    console.log(`controls_load: C23 | ${build.request} | ${build.trigger} | not exercised: ${why}`);
  } else {
    record(build, probe, buildShown, `${note}${note ? "; " : ""}the output line reads ${JSON.stringify(text.slice(0, 100))}`);
  }
  await clickText(win, "[data-top-bar]", "studio").catch(() => undefined);
}

/** Escape while pane 3's turn runs: the interrupt. Frees the turn's held POST in window mode, so it runs after every other row. */
async function interrupt(rig: Rig): Promise<void> {
  const { win } = rig;
  const spec: RowSpec = { id: "C29", request: "POST /api/session/<id>/interrupt", trigger: `Escape in pane ${CONTROL_PANE} while its turn runs`, bound: BOUND, shown: true, match: (e) => e.method === "POST" && /\/interrupt(\?|$)/.test(e.path) };
  await row(spec, async (probe) => {
    await focusPane(win, CONTROL_PANE);
    const before = await countRows(win, CONTROL_PANE, "Interrupted", "");
    probe.t0 = Date.now();
    await win.keyboard.press("Escape");
    return shownWithin(spec.bound, probe.t0, () => hasRow(win, CONTROL_PANE, "Interrupted", "", before));
  });
}

/** /exit in pane 3: POST .../end, and the pane unbinds. Frees the session's stream, so it is the last row. */
async function endSession(rig: Rig): Promise<void> {
  const { win } = rig;
  const spec: RowSpec = { id: "C19", request: "POST /api/session/<id>/end", trigger: `/exit typed in pane ${CONTROL_PANE}`, bound: BOUND, shown: true, match: (e) => e.method === "POST" && /\/end$/.test(e.path) };
  await row(spec, async (probe) => {
    await typeLine(win, CONTROL_PANE, "/exit");
    return shownWithin(spec.bound, probe.t0, async () => (await idOf(win, CONTROL_PANE)) === "");
  });
}

// ── the run ───────────────────────────────────────────────────────────────────────────────────────

async function run(app: ElectronApplication, shots: string): Promise<string[]> {
  const rig = await setUp(app);
  const { win } = rig;
  occupancyLog.push(`the streams open: ${poolLine()}`);
  console.log(`controls_load: pool — ${occupancyLog[0]}`);
  await win.screenshot({ path: join(shots, "panes.png") }).catch(() => undefined);
  await armFolder(rig);
  await firstMessage(rig);
  await controls(rig);
  await deepLink(rig);
  await recordsPage(rig);
  await assayPage(rig);
  await studioPage(rig);
  await interrupt(rig);
  await endSession(rig);
  await win.screenshot({ path: join(shots, "end.png") }).catch(() => undefined);
  return pendingAll().filter((entry) => !isTurnPost(entry) && entry.type !== "eventsource").map((entry) => `${entry.method} ${entry.path} (${entry.type}), pending ${Date.now() - entry.t0} ms`);
}

// ── the trace, the verdicts, the exit code ────────────────────────────────────────────────────────

/** The tag a row's action writes once the request has answered, and the row it belongs to. SESSION_END_REQUESTED is written as the call
 *  starts, and DEEP_LINK_RECEIVED when main hands the link to the window: both show the action was made, not that its request answered. */
const WINDOW_TAGS: [Signal, string][] = [
  [Signal.SESSIONS_LOADED, "C02"], [Signal.WORKSPACE_ADDED, "C07"], [Signal.SESSION_OPEN_ACKED, "C10"], [Signal.ASSAYS_LOADED, "C04"],
  [Signal.SPEC_VALIDATED, "C21"], [Signal.SPEC_BUILT, "C23"], [Signal.TURN_INTERRUPTED, "C29"], [Signal.SESSION_RENAMED, "C28"],
  [Signal.SESSION_END_REQUESTED, "C19"],
];

/** The first time at or after the row's action start that `walls` holds, as ms after it; a verdict that the tag was written within the row's bound.
 *  A tag written after the bound is a miss: when a request waits in the pool, its tag is written when the app's teardown frees a connection. */
function traceVerdict(tag: string, rowId: string, walls: number[]): string {
  const clock = rowClock.get(rowId) ?? { t0: Infinity, bound: 0 };
  const first = walls.filter((wall) => wall >= clock.t0).sort((a, b) => a - b)[0];
  const after = first === undefined ? null : first - clock.t0;
  const ok = after !== null && after <= clock.bound;
  const why = after === null ? `${walls.length} written, none after row ${rowId}'s action started` : `written ${after} ms after the action (bound ${clock.bound} ms)`;
  steps.verdicts.push({ name: `the trace holds ${tag} within ${rowId}'s bound`, bound: clock.bound, ms: after ?? 0, ok, why, streams: "" });
  return `${tag} ${walls.length}${after === null ? "" : ` (first +${after} ms)`}`;
}

/** What the window and main wrote, read after the app has closed. */
function printTrace(launch: Launch): void {
  const records = windowRecords(launch) as (WindowRecord & { wall: string })[];
  const parts = WINDOW_TAGS.filter(([, rowId]) => !notExercised.has(rowId))
    .map(([tag, rowId]) => traceVerdict(tag, rowId, records.filter((record) => record.name === String(tag)).map((record) => Date.parse(record.wall))));
  const traces = join(launch.state, "electron", "logs", "traces");
  const boot = readdirSync(traces).sort().pop() as string;
  const links: number[] = [];
  forEachJsonlLine(join(traces, boot, "main.jsonl"), (line) => {
    const record = JSON.parse(line) as { name: string; wall: string };
    if (record.name === String(Signal.DEEP_LINK_RECEIVED)) links.push(Date.parse(record.wall));
  });
  parts.push(traceVerdict(String(Signal.DEEP_LINK_RECEIVED), "D19", links));
  console.log(`controls_load: trace — ${parts.join("; ")}`);
}

function printVerdicts(): void {
  console.log("controls_load: step | bound ms | took ms | verdict");
  for (const verdict of steps.verdicts) console.log(`  ${verdict.name} | ${verdict.bound} | ${verdict.ms} | ${verdict.ok ? "ok" : `MISSED: ${verdict.why}`}`);
  console.log("controls_load: the pool's occupancy:");
  for (const line of occupancyLog) console.log(`  ${line}`);
  const missing = ["C02", "C04", "C05", "C07", "C08", "C10", "C19", "C21", "C22", "C23", "C24", "C26", "C27", "C28", "C29", "D19"].filter((id) => !rowIds.has(id));
  console.log(`controls_load: ${rowIds.size} of the 16 inventory rows have a line above${missing.length ? `; no line for ${missing.join(", ")}` : ""}${notExercised.size ? `; not exercised: ${[...notExercised].map(([id, why]) => `${id} (${why})`).join("; ")}` : ""}`);
}

function countByRoute(lines: string[]): string {
  const by = new Map<string, number>();
  for (const line of lines) {
    const route = line.replace(/^HELD /, "").split(" (")[0].replace(/\/(session|records)\/[^/?]+/, "/$1/<id>").replace(/\?.*$/, "");
    by.set(route, (by.get(route) ?? 0) + 1);
  }
  return Array.from(by).sort((a, b) => b[1] - a[1]).map(([route, n]) => `${n} x ${route}`).join(", ");
}

function poolSum(): string {
  const held = TURNS === "window" ? `, and the window's turns hold ${PANES} POSTs` : "";
  return `${PANES} streaming pane(s) hold ${PANES} streams${held}, against the pool of six (Chromium held at most ${peakOccupied})`;
}

function printFailure(pending: string[], missed: Steps["verdicts"], waiting: boolean): void {
  console.error(`controls_load: FAIL (${waiting ? "requests pending" : "nothing pending"}) — ${missed.length} step(s) missed with ${PANES} streaming pane(s), turns from the ${TURNS}; ${poolSum()}; ${pending.length} request(s) still pending`);
  console.error(`  pending at the end by route: ${countByRoute(pending)}`);
  for (const line of pending.slice(0, MAX_LISTED)) console.error(`  pending: ${line}`);
  if (pending.length > MAX_LISTED) console.error(`  ... and ${pending.length - MAX_LISTED} more pending`);
  for (const entry of missed) console.error(`  missed: ${entry.name} (bound ${entry.bound} ms): ${entry.why}${entry.pending?.length ? `; ${entry.pending.length} waiting then (${countByRoute(entry.pending)})` : ""}`);
}

/** The exit code: 0 pass, 1 a bound missed with requests pending, 2 a failure with nothing pending. */
function finish(pending: string[]): number {
  const missed = steps.verdicts.filter((entry) => !entry.ok);
  if (missed.length === 0) {
    console.log(`controls_load: ok — passes with ${PANES} streaming pane(s), turns from the ${TURNS}: every request of the 16 rows answered and showed within its bound (${BOUND} ms; ${BUILD_BOUND} ms for the build)${notExercised.size ? `, except ${[...notExercised.keys()].join(", ")}, not exercised (see above)` : ""}; ${poolSum()}.`);
    return 0;
  }
  const waiting = pending.length > 0 || missed.some((entry) => (entry.pending ?? []).length > 0);
  printFailure(pending, missed, waiting);
  return waiting ? 1 : 2;
}

interface Broken { rule: string; pane: number | null }

function breaksOf(state: string): Broken[] {
  const traces = join(state, "electron", "logs", "traces");
  const out: Broken[] = [];
  if (!existsSync(traces)) return out;
  for (const boot of readdirSync(traces)) {
    const file = join(traces, boot, "main.jsonl");
    if (!existsSync(file)) continue;
    forEachJsonlLine(file, (line) => {
      if (!line.includes('"INVARIANT_BROKEN"')) return;
      const payload = (JSON.parse(line) as { payload: { rule: string; context: { state: { pane_id?: number | null } } } }).payload;
      out.push({ rule: payload.rule, pane: payload.context.state.pane_id ?? null });
    });
  }
  return out;
}

/** T4 is counted and reported; any other break fails a run that otherwise passed. */
function judgeBreaks(state: string, code: number): number {
  const broken = breaksOf(state);
  const t4 = broken.filter((entry) => entry.rule === "T4");
  const other = broken.filter((entry) => entry.rule !== "T4");
  console.log(`controls_load: INVARIANT_BROKEN in main.jsonl: ${t4.length} T4${t4.length ? ` (panes ${t4.map((entry) => String(entry.pane)).join(", ")})` : ""}; ${other.length} other${other.length ? `: ${other.map((entry) => `${entry.rule} pane ${String(entry.pane)}`).join(", ")}` : ""}`);
  return other.length > 0 && code === 0 ? 2 : code;
}

// ── running itself at other pane counts ───────────────────────────────────────────────────────────

/** Runs this gate at `panes` in a child process, as the same turn mode; the exit code and the line that says why. */
function runAt(panes: number): { code: number; tail: string } {
  const child = spawnSync("npx", ["tsx", __filename], { env: { ...process.env, PANES: String(panes), CONTROLS_CHILD: "1", CONTROLS_SWEEP: "" }, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, timeout: 20 * 60_000 });
  const lines = `${child.stdout}${child.stderr}`.split("\n").filter((line) => /controls_load: (ok|FAIL)/.test(line));
  return { code: child.status ?? 2, tail: lines[lines.length - 1] ?? "no verdict line" };
}

/** The smallest PANES from `from` to the most the sweep tries at which the gate does not pass, or null. */
function smallestFailing(from: number): number | null {
  for (let panes = from; panes <= MAX_PANES - 2; panes++) {
    const result = runAt(panes);
    console.log(`controls_load: sweep — PANES=${panes}: exit ${result.code}; ${result.tail}`);
    if (result.code !== 0) return panes;
  }
  return null;
}

/** Drives the app to its end and closes it; the requests still pending, and the exit code of the verdicts. */
async function drive(launch: Launch, shots: string): Promise<number> {
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let pending: string[] = [];
  try {
    pending = await run(app, shots);
  } catch (err) {
    console.error(`controls_load: FAIL (no verdict) — ${(err as Error).message}`);
    steps.verdicts.push({ name: "the run reached its end", bound: 0, ms: 0, ok: false, why: (err as Error).message.split("\n")[0], streams: "", pending: waitingLines() });
    pending = waitingLines();
  } finally {
    await app.close().catch(() => undefined);
  }
  try {
    printTrace(launch);
    printVerdicts();
    return finish(pending);
  } catch (err) {
    console.error(`controls_load: FAIL (no verdict) — ${(err as Error).message}`);
    printVerdicts();
    return 2;
  }
}

function checkEnvironment(): void {
  if (TURNS !== "node" && TURNS !== "window") throw new Error(`CONTROLS_TURNS=${String(process.env.CONTROLS_TURNS)}: "node" or "window"`);
  if (!Number.isInteger(PANES) || PANES < 1 || PANES > MAX_PANES - 2) throw new Error(`PANES=${String(process.env.PANES)}: 1 to ${MAX_PANES - 2} (the window holds ${MAX_PANES} panes, and two are the unbound ones)`);
}

async function main(): Promise<void> {
  checkEnvironment();
  if (process.env.CONTROLS_SWEEP === "1") {
    const failing = smallestFailing(1);
    console.log(`controls_load: sweep — ${failing === null ? `the gate passes at every PANES from 1 to ${MAX_PANES - 2}` : `the smallest PANES at which the gate does not pass is ${failing}`} (turns from the ${TURNS})`);
    process.exit(failing === null ? 0 : 1);
  }
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const shots = join(__dirname, "..", "..", "runs", "packaged", `sprint-672-${stamp}-${PANES}-panes-${TURNS}`);
  mkdirSync(shots, { recursive: true });
  // plantsBreaks: cleanup must not exit on a T4; judgeBreaks reads every break.
  const launch = launchArgs({ plantsBreaks: true });
  const code = judgeBreaks(launch.state, await drive(launch, shots));
  rmSync(join(__dirname, ".scratch", `controls-ws-${process.pid}`), { recursive: true, force: true });
  launch.cleanup({ keep: code !== 0 });
  if (code === 0 && !process.env.CONTROLS_CHILD) {
    const failing = smallestFailing(PANES + 1);
    console.log(`controls_load: passes today at PANES=${PANES}; ${failing === null ? `it also passes at every larger PANES up to ${MAX_PANES - 2}, the most the window holds, so no PANES fails` : `the smallest PANES at which it fails is ${failing}`}`);
  }
  process.exit(code);
}

void main();
