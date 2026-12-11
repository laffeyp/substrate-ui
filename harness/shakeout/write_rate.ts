// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The write-rate gate (sprint 669; connection-architecture refactor, stage 1; inventory rows D01, D02, D06, D07, D09, E01,
// E02). Three triggers in the editor turn a session's writes into requests, with no coalescing:
//   - Centre.tsx's read effect lists the pane's `writeCount` as a dependency, and that count rises on every ToolResult and
//     FileWritten, so each write re-reads the open file and its diff (GET /file?as=latin-1, GET /diff?path=; D06, D07);
//   - FileTree.tsx's watch handler re-reads every folder the tree has read and the diff on each watch message (D01, D02);
//   - Search.tsx's watch handler runs the search again 200 ms after each watch message (D09).
// Card 657's streaming turn is one bash whose result lands when the turn ends, so it never sees them. This gate makes the
// writes the load.
//
// What it drives, in one window: pane 1 is a session whose script is WRITES (default 100) short bash calls, each writing one
// file under the workspace (`echo wr-needle-<i> > f<i>.txt && echo step <i> > last.txt`). Pane 1's editor is open with the
// tree expanded over three folders, last.txt shown, and the search tab holding the query `wr-needle`. Panes 2 to PANES
// (default 3) are session panes whose turns stream (lib/window_load.ts STREAM_COMMAND), so the pool is not empty. One more
// pane holds a second session that is sent a message and has a file read while the writes run.
//
// What it measures, each request named: the editor's requests per second by route family while the writes run, and the total
// per write; the delay from the last write on disk to the tree, the open file and the search results showing it; the time for
// the second pane's reply to settle and for its file read to answer.
//
// What it asserts: the tree, the file and the search show the final state within 2 s of the last write; the second pane's
// reply settles within 10 s and its file read within 5 s. The rate numbers are reported either way, as the baseline stages 4,
// 5 and 7 must not worsen. Exit 0 pass, 1 a bound missed with requests pending, 2 a failure with nothing pending.
//
// The second pane is driven through its controller (`window.__vm.get(n).sendTurn`) and a page `fetch` of its file, not typed
// into: the editor is the window's view while pane 1 writes, so the other panes are not drawn. The requests are the ones the
// input bar and the editor send.
//
// T4 (electron/main/invariants: a pane that draws nothing for 1 s while behind) breaks for each pane the editor hides while it
// folds (BLACKBOARD 2026-12-05, card 667). Panes 2 and up fold behind the editor by construction, so a T4 for any pane but
// pane 1 is counted and reported, and any other break fails the run.
//
// Drivers are lib/window_load.ts, shared with connection_budget.ts and four_windows_load.ts. Sprint 695: the editor's requests run in the
// window host (the window link, cards 690 and 691) and the controller's in the pane's, so the gate reads them at the client boundary
// (`Network.watchClient`) beside the page's network; the rates below count the requests there.
// SHAKEOUT_APP=<Substrate.app> runs the bundle. It joins gates:electron at milestone 1.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { PaneDrawnConnection, Signal } from "../../web/vocabulary/signals.gen";
import { daemonOf } from "../library/daemon_client";
import { forEachJsonlLine, windowRecords } from "../library/trace_reading";
import { launchArgs, type Launch } from "../library/launch";
import { waitForApp } from "../library/window_reading";
import { bigWorkspace } from "../library/code_fixture_workspace";
import {
  ATTACH_BOUND, QUIT_BOUND, READ_BOUND, REPLY_BOUND, Network, Steps, createSession, fileServiceRecords, focusPane, isTurnPost, paneState, pendingLine, plantHang, quit, reportTracker, sessionApi, sleep,
  smallWorkspace, splitPane, startAttach, setEditor, until, type HangPlant, type Session, type Tracked, type TurnStart,
} from "./lib/window_load";

const WRITES = Number(process.env.WRITES ?? 100);
const PANES = Number(process.env.PANES ?? 3);
/** The tree, the open file and the search must show the last write within this many ms of it landing on disk. */
const FINAL_BOUND = 2_000;
/** The second pane's file read. */
const SECOND_READ_BOUND = 5_000;
/** How long past the bound the final state is still waited for, so the report says how late it was. */
const FINAL_GRACE = 8_000;
const POLL = 20;
const MAX_LISTED = 20;
/** Who starts the writing turn: `node` this process, so the turn's POST is outside the window's pool (with the default pane count the pool is
 *  full of streams before the writes start, and a POST sent from the window would wait behind them and no write would land); `window`
 *  the editor's input bar, as a person does, which holds one connection for the whole turn (inventory row C17). */
const TURNS = (process.env.WRITE_TURNS ?? "node") as TurnStart;
const QUERY = "wr-needle";
const TAG = "w";

const net = new Network();
let plant: HangPlant | null = null;
const waitingLines = () => net.pendingNow().map((entry) => pendingLine(entry));
const steps = new Steps(undefined, waitingLines);

// ── reading the window ────────────────────────────────────────────────────────────────────────────

interface Final { tree: boolean; file: boolean; search: boolean }

/** Whether the tree has the last file's row, the open file shows the last step, and the search lists the last file. The
 *  search and tree tabs are both mounted (one hidden), so each is read from the DOM, not from what is visible. */
const finalState = (win: Page) => win.evaluate<Final>(`(function () {
  var host = Array.from(document.querySelectorAll("[data-editor-code]")).filter(function (e) { return e.offsetParent !== null; })[0] || document.querySelector("[data-editor-code]");
  var root = host && host.shadowRoot;
  var content = root && root.querySelector(".cm-content");
  return {
    tree: !!document.querySelector('[data-tree-row="f${WRITES}.txt"]'),
    file: !!content && content.textContent.trim() === "step ${WRITES}",
    search: !!document.querySelector('[data-search-line^="f${WRITES}.txt:"]'),
  };
})()`);

const treeHas = (win: Page, rel: string) => win.evaluate<boolean>(`!!document.querySelector('[data-tree-row="${rel}"]')`);
const shownFile = (win: Page) => win.evaluate<{ tab: string | null; text: string }>(`(function () {
  var tab = document.querySelector('[data-editor-tab][data-active="1"]');
  var host = Array.from(document.querySelectorAll("[data-editor-code]")).filter(function (e) { return e.offsetParent !== null; })[0] || document.querySelector("[data-editor-code]");
  var content = host && host.shadowRoot && host.shadowRoot.querySelector(".cm-content");
  return { tab: tab ? tab.getAttribute("data-editor-tab") : null, text: content ? content.textContent.trim() : "" };
})()`);

async function openLast(win: Page): Promise<void> {
  await win.locator('[data-tree-row="last.txt"]').first().click();
  await until("last.txt shown with its first text", READ_BOUND, () => shownFile(win), (read) => read.tab === "last.txt" && read.text === "step 0");
}

/** The editor as a person leaves it before a turn that writes: the tree open over three folders, a file shown, the search tab
 *  holding a query. Pane 1's editor is open when this runs. */
async function setUpEditor(win: Page): Promise<void> {
  for (const dir of [TAG, `${TAG}/a`, `${TAG}/d`]) {
    await until(`the tree row ${dir}`, READ_BOUND, () => treeHas(win, dir), (found) => found);
    await win.locator(`[data-tree-row="${dir}"]`).first().click();
    await until(`${dir} opened`, READ_BOUND, () => win.evaluate<boolean>(`document.querySelector('[data-tree-row="${dir}"]').getAttribute("data-tree-active") !== null && document.querySelector('[data-tree-row="${dir}"] [data-tree-name]').textContent.startsWith("▾")`), (open) => open);
  }
  await until("the tree row last.txt", READ_BOUND, () => treeHas(win, "last.txt"), (found) => found);
  await openLast(win);
  await win.locator('[data-editor-left-tab="search"]').first().click();
  const box = win.locator('[data-search-input="query"]').first();
  await box.waitFor({ state: "visible", timeout: READ_BOUND });
  await box.fill(QUERY);
}

// ── what the disk says ────────────────────────────────────────────────────────────────────────────

const lastText = (root: string) => { try { return readFileSync(join(root, "last.txt"), "utf8").trim(); } catch { return ""; } };

interface Storm { tStart: number; tEnd: number; peakWaiting: number; atQuarter: number }

/** The editor's requests (not streams, not the held turn POST) seen waiting longer than a second, by request, with the longest
 *  wait seen. A request that is answered once the writes end leaves no pending line to name; this keeps it. */
const STUCK_MS = 1_000;
const stuck = new Map<Tracked, number>();
function sampleStuck(): void {
  const now = Date.now();
  for (const entry of net.pendingNow(1)) {
    if (entry.type === "eventsource" || isTurnPost(entry) || now - entry.t0 < STUCK_MS) continue;
    stuck.set(entry, Math.max(stuck.get(entry) ?? 0, now - entry.t0));
  }
}
const stuckLines = () => Array.from(stuck).map(([entry, ms]) => `${entry.method} ${entry.path} (${entry.type}), waited ${ms} ms [${entry.sender}]`);

/** Polls the workspace until the first write, the quarter mark (the second pane starts its work there) and the last write. */
async function watchWrites(root: string, onQuarter: () => void): Promise<Storm> {
  const quarter = Math.max(1, Math.ceil(WRITES / 4));
  const deadline = Date.now() + WRITES * 1_500 + 30_000;
  const storm: Storm = { tStart: 0, tEnd: 0, peakWaiting: 0, atQuarter: 0 };
  let fired = false;
  while (Date.now() < deadline) {
    const now = Date.now();
    storm.peakWaiting = Math.max(storm.peakWaiting, net.pendingNow(1).filter((entry) => entry.type !== "eventsource" && !isTurnPost(entry)).length);
    sampleStuck();
    if (!storm.tStart && existsSync(join(root, "f1.txt"))) storm.tStart = now;
    if (!fired && existsSync(join(root, `f${quarter}.txt`))) { fired = true; storm.atQuarter = now; onQuarter(); }
    if (lastText(root) === `step ${WRITES}`) { storm.tEnd = now; return storm; }
    await sleep(POLL);
  }
  throw new Error(`the writes did not finish: last.txt reads ${JSON.stringify(lastText(root))}, want "step ${WRITES}"`);
}

// ── the second pane ───────────────────────────────────────────────────────────────────────────────

interface Second { replyMs: number | null; readMs: number | null; replyDone: number | null }

/** A message to the second pane's session and a read of its file, started together; each is timed to its answer. */
async function secondPane(win: Page, pane: number, session: string): Promise<Second> {
  const out: Second = { replyMs: null, readMs: null, replyDone: null };
  const before = (await paneState(win, pane))?.envelopes ?? 0;
  const started = Date.now();
  // The reply starts in the window; the file read is the gate's own, from its process (sprint 706: the page opens no connection).
  const sent = win.evaluate(`void window.__vm.get(${pane}).sendTurn("hello")`);
  const answered = daemonOf(win).call("GET", `/api/session/${encodeURIComponent(session)}/file?path=note.txt`, undefined, SECOND_READ_BOUND)
    .then((got) => ({ status: got.status }), (err: Error) => ({ error: err.message }));
  await sent;
  const reply = until("the second pane's reply parked", REPLY_BOUND, () => paneState(win, pane), (state) => (state?.envelopes ?? 0) > before && !!state?.parkReason)
    .then(() => { out.replyMs = Date.now() - started; out.replyDone = Date.now(); }, () => undefined);
  const read = answered.then((answer) => { if ("status" in answer && answer.status === 200) out.readMs = Date.now() - started; });
  await Promise.all([reply, read]);
  return out;
}

// ── the report ────────────────────────────────────────────────────────────────────────────────────

const FAMILIES: [string, (entry: Tracked) => boolean][] = [
  ["/files (tree folder reads)", (entry) => entry.method === "GET" && /\/files\?dir=/.test(entry.path)],
  ["/diff (the tree's, whole workspace)", (entry) => entry.method === "GET" && /\/diff$/.test(entry.path)],
  ["/diff?path= (the open file's)", (entry) => entry.method === "GET" && /\/diff\?path=/.test(entry.path)],
  ["/file (the open file's read)", (entry) => entry.method === "GET" && /\/file\?path=/.test(entry.path)],
  ["/search", (entry) => entry.method === "POST" && /\/search$/.test(entry.path)],
];

/** Requests per second by route family while the writes ran, and the total per write. Only the writing session's requests
 *  count: the second pane's file read is the same family and is not the editor's. */
function rates(writer: string, storm: Storm): number {
  const seconds = (storm.tEnd - storm.tStart) / 1000;
  const mine = (entry: Tracked) => entry.win === 1 && entry.path.includes(encodeURIComponent(writer));
  const inStorm = net.tracked.filter((entry) => mine(entry) && entry.t0 >= storm.tStart && entry.t0 <= storm.tEnd);
  console.log(`write_rate: ${WRITES} writes in ${seconds.toFixed(1)} s (${(WRITES / seconds).toFixed(1)} per second); editor requests by route family while they ran:`);
  let total = 0;
  for (const [name, match] of FAMILIES) {
    const hits = inStorm.filter(match);
    total += hits.length;
    const slowest = hits.reduce((worst, entry) => Math.max(worst, (entry.tResponse ?? Date.now()) - entry.t0), 0);
    console.log(`  ${name}: ${hits.length} requests, ${(hits.length / seconds).toFixed(2)} per second, ${(hits.length / WRITES).toFixed(2)} per write, slowest answered in ${slowest} ms`);
  }
  console.log(`  total: ${total} requests, ${(total / seconds).toFixed(2)} per second, ${(total / WRITES).toFixed(2)} per write; peak ${storm.peakWaiting} request(s) sent and not answered at once`);
  // The controller's own re-reads on the same writes (inventory row C11: one /tasks per bash ToolResult, no in-flight guard); not the editor's, so not in the total.
  const tasks = inStorm.filter((entry) => entry.method === "GET" && /\/tasks$/.test(entry.path));
  console.log(`  beside it, not the editor's: /tasks (the controller, one per bash result): ${tasks.length} requests, ${(tasks.length / seconds).toFixed(2)} per second, ${(tasks.length / WRITES).toFixed(2)} per write`);
  return total;
}

/** The file service's tags and the window's, after the app has closed. The service host's tags are written by main (`main.jsonl`), the daemon's own in `server.jsonl`: both are read. */
function printTrace(launch: Launch): void {
  const records = windowRecords(launch);
  const count = (tag: Signal) => records.filter((record) => record.name === String(tag)).length;
  const names = fileServiceRecords(launch, [Signal.FILES_LISTED, Signal.FILE_READ, Signal.FILES_SEARCHED]).map((record) => record.name);
  const served = (tag: Signal) => names.filter((name) => name === String(tag)).length;
  console.log(`write_rate: trace — STREAM_ATTACHED ${count(Signal.STREAM_ATTACHED)}; EDITOR_SEARCH_QUERIED ${count(Signal.EDITOR_SEARCH_QUERIED)}; FILES_LISTED ${served(Signal.FILES_LISTED)}, FILE_READ ${served(Signal.FILE_READ)}, FILES_SEARCHED ${served(Signal.FILES_SEARCHED)}`);
}

interface Broken { rule: string; pane: number | null }

/** Every INVARIANT_BROKEN in the launch's main.jsonl files. */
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

/** T4 for a pane the editor hides while it folds is the scenario's own (card 667's gate counts it the same way); any other
 *  break is the app breaking a rule of its own vocabulary and fails a run that would have passed. */
function judgeBreaks(state: string, code: number): number {
  const broken = breaksOf(state);
  const expected = broken.filter((entry) => entry.rule === "T4" && entry.pane !== 1);
  const other = broken.filter((entry) => !expected.includes(entry));
  console.log(`write_rate: INVARIANT_BROKEN in main.jsonl: ${expected.length} T4 for a pane behind the editor (panes 2 and up fold under it and draw nothing, by construction); ${other.length} other${other.length ? `: ${other.map((entry) => `${entry.rule} pane ${String(entry.pane)}`).join(", ")}` : ""}`);
  return other.length > 0 && code === 0 ? 2 : code;
}

// ── the run ───────────────────────────────────────────────────────────────────────────────────────

interface Rig { win: Page; api: Session; writer: string; root: string; streamers: string[]; extra: string; extraPane: number }

/** Sessions, panes, streams: pane 1 the writer (no turn yet), panes 2 to PANES streaming, one idle pane for the second session. */
async function setUp(app: ElectronApplication): Promise<Rig> {
  const win = await app.firstWindow({ timeout: 30_000 });
  // Before the page's own scripts run where they can: its first requests (the boot loaders) are the controller's, in the window host.
  await net.watchClient(win, 1);
  await waitForApp(win);
  win.setDefaultTimeout(10_000);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setContentSize(1512, 945); });
  const origin = new URL(win.url()).origin;
  net.watch(win, origin, 1);
  const api = sessionApi(origin);
  const { root } = bigWorkspace(TAG);
  writeFileSync(join(root, "last.txt"), "step 0\n");
  const script = Array.from({ length: WRITES }, (_, index) => ["bash", [`echo ${QUERY}-${index + 1} > f${index + 1}.txt && echo step ${index + 1} > last.txt`]]);
  const made = await api.post("/api/session", { driver: "deterministic", name: "write-rate", workspace: root, make_repository: false, driver_params: { script } });
  const writer = made.session_id as string;
  const streamers = await Promise.all(Array.from({ length: PANES - 1 }, (_, index) => createSession(api, `write-rate-${index + 2}`, smallWorkspace(`wr${index + 2}`), true)));
  const extra = await createSession(api, "write-rate-extra", smallWorkspace("wr-extra"), false);
  const sessions = [writer, ...streamers, extra];
  for (let pane = 1; pane <= sessions.length; pane++) {
    if (pane > 1) await splitPane(win, pane);
    await startAttach(win, pane, sessions[pane - 1]);
    await steps.step(`pane ${pane} stream attached`, ATTACH_BOUND, async () => {
      await until(`pane ${pane} connected`, ATTACH_BOUND, () => paneState(win, pane), (state) => state?.sessionId === sessions[pane - 1] && state.connection === String(PaneDrawnConnection.CONNECTED));
    });
  }
  const before = await Promise.all(streamers.map((_, index) => paneState(win, index + 2)));
  // POST /turn answers when the turn parks, which is after the five minutes the script runs: not awaited.
  for (const id of streamers) void api.post(`/api/session/${id}/turn`, { text: "run the script" }).catch(() => undefined);
  for (let index = 0; index < streamers.length; index++) {
    await steps.step(`pane ${index + 2} receives its streaming turn`, ATTACH_BOUND, async () => {
      await until(`pane ${index + 2} envelopes grow`, ATTACH_BOUND, () => paneState(win, index + 2), (state) => (state?.envelopes ?? 0) >= (before[index]?.envelopes ?? 0) + 5);
    });
  }
  return { win, api, writer, root, streamers, extra, extraPane: sessions.length };
}

/** The final-state delays after the last write, each polled until it holds or the grace ends. */
async function settle(win: Page, tEnd: number): Promise<{ tree: number | null; file: number | null; search: number | null }> {
  const at: { tree: number | null; file: number | null; search: number | null } = { tree: null, file: null, search: null };
  const deadline = tEnd + FINAL_BOUND + FINAL_GRACE;
  while (Date.now() < deadline && (at.tree === null || at.file === null || at.search === null)) {
    const read = await finalState(win);
    sampleStuck();
    const now = Date.now();
    for (const key of ["tree", "file", "search"] as const) if (at[key] === null && read[key]) at[key] = Math.max(0, now - tEnd);
    await sleep(POLL);
  }
  return at;
}

async function drive(rig: Rig, shots: string): Promise<void> {
  const { win, writer, root } = rig;
  await steps.step("focus pane 1", READ_BOUND, () => focusPane(win, 1));
  await steps.step("open the editor", READ_BOUND, () => setEditor(win, true, READ_BOUND));
  await steps.step("the tree open over three folders, last.txt shown, the search tab holding the query", READ_BOUND * 3, () => setUpEditor(win));
  console.log(`write_rate: ${net.streamsOpen(1).length} streams open and ${net.heldTurns(1).length} turn POSTs held before the writes (the pool is six)`);
  const sentAt = Date.now();
  if (TURNS === "node") {
    void rig.api.post(`/api/session/${writer}/turn`, { text: "write the files" }).catch(() => undefined);
  } else {
    const bar = win.locator('[data-editor-area="bottom"] textarea[data-input-bar]').first();
    await bar.click();
    await bar.fill("write the files");
    await win.keyboard.press("Enter");
  }
  const second: { run: Promise<Second> | null } = { run: null };
  const storm = await watchWrites(root, () => { second.run = secondPane(win, rig.extraPane, rig.extra); });
  const answered = second.run ? await second.run : { replyMs: null, readMs: null, replyDone: null };
  const settled = await settle(win, storm.tEnd);
  await win.locator('[data-editor-left-tab="files"]').first().click();
  await win.screenshot({ path: join(shots, "end-files.png") });
  await win.locator('[data-editor-left-tab="search"]').first().click();
  await win.screenshot({ path: join(shots, "end-search.png") });
  const total = rates(writer, storm);
  console.log(`write_rate: turn started from the ${TURNS}; first write ${storm.tStart - sentAt} ms after it was sent; the second pane started at the quarter mark (write ${Math.ceil(WRITES / 4)})`);
  report(storm, settled, answered, total);
}

/** Puts each measured time against its bound as a step verdict, and says what was measured. */
function report(storm: Storm, settled: { tree: number | null; file: number | null; search: number | null }, second: Second, total: number): void {
  const miss = (name: string, bound: number, ms: number | null, what: string) => {
    const ok = ms !== null && ms <= bound;
    steps.verdicts.push({ name, bound, ms: ms ?? bound, ok, why: ms === null ? `${what} never showed` : `${what} took ${ms} ms`, streams: "", ...(ok ? {} : { pending: [...waitingLines(), ...stuckLines()] }) });
  };
  miss("the tree shows the last file within 2 s of the last write", FINAL_BOUND, settled.tree, `the tree row f${WRITES}.txt`);
  miss("the open file shows the last step within 2 s of the last write", FINAL_BOUND, settled.file, `last.txt reading step ${WRITES}`);
  miss("the search lists the last file within 2 s of the last write", FINAL_BOUND, settled.search, `the search row f${WRITES}.txt`);
  miss("the second pane's reply settles", REPLY_BOUND, second.replyMs, "the reply");
  miss("the second pane's file read answers", SECOND_READ_BOUND, second.readMs, "the read");
  const during = second.replyDone !== null && second.replyDone <= storm.tEnd;
  console.log(`write_rate: delays after the last write: tree ${String(settled.tree)} ms, file ${String(settled.file)} ms, search ${String(settled.search)} ms (bound ${FINAL_BOUND}); second pane: reply ${String(second.replyMs)} ms (bound ${REPLY_BOUND}), file read ${String(second.readMs)} ms (bound ${SECOND_READ_BOUND}); the reply settled ${second.replyDone === null ? "never" : during ? "inside the writes" : "after the writes ended"}; ${total} editor requests`);
}

function printVerdicts(): void {
  console.log("write_rate: step | bound ms | took ms | verdict");
  for (const verdict of steps.verdicts) console.log(`  ${verdict.name} | ${verdict.bound} | ${verdict.ms} | ${verdict.ok ? "ok" : `MISSED: ${verdict.why}`}`);
}

/** "GET /api/session/<id>/tasks" counted, so a list of a hundred and seventy lines reads as a few. */
function countByRoute(lines: string[]): string {
  const by = new Map<string, number>();
  for (const line of lines) {
    const route = line.replace(/^HELD /, "").split(" (")[0].replace(/\/(session|records)\/[^/?]+/, "/$1/<id>");
    by.set(route, (by.get(route) ?? 0) + 1);
  }
  return Array.from(by).sort((a, b) => b[1] - a[1]).map(([route, n]) => `${n} x ${route}`).join(", ");
}

/** The pool's arithmetic at the end of the writes: six connections for the origin, shared by every window. */
function verdict(pending: string[], open: string[], held: string[]): number {
  const missed = steps.verdicts.filter((entry) => !entry.ok);
  const pool = `${open.length} streams open + ${held.length} turn POSTs held = ${open.length + held.length} of the pool's six`;
  if (missed.length === 0) {
    console.log(`write_rate: ok — passes with ${PANES} session panes (${pool}); ${WRITES} writes, final state within ${FINAL_BOUND} ms in the tree, the file and the search, the second pane replied and read. Raise PANES until the pool of six is full to find where it first fails.`);
    return 0;
  }
  const waiting = pending.length > 0 || stuck.size > 0;
  console.error(`write_rate: FAIL (${waiting ? "requests pending" : "nothing pending"}) — ${missed.length} step(s) missed with ${PANES} session panes; ${pool}; ${pending.length} request(s) still pending`);
  console.error(`  pending at the end by route: ${countByRoute(pending)}`);
  console.error(`  ${stuck.size} request(s) waited over ${STUCK_MS} ms during the run, longest ${Math.max(0, ...stuck.values())} ms: ${countByRoute(stuckLines())}`);
  for (const line of pending.slice(0, MAX_LISTED)) console.error(`  pending: ${line}`);
  if (pending.length > MAX_LISTED) console.error(`  ... and ${pending.length - MAX_LISTED} more pending`);
  for (const entry of missed) console.error(`  missed: ${entry.name} (bound ${entry.bound} ms): ${entry.why}${entry.pending ? `; ${entry.pending.length} waiting then (${countByRoute(entry.pending)})` : ""}`);
  return waiting ? 1 : 2;
}

async function run(app: ElectronApplication, launch: Launch, shots: string): Promise<number> {
  const rig = await setUp(app);
  await drive(rig, shots);
  // Before the pending list is read: it waits for a request in flight to answer, and a held one then fails the gate (sprint 707).
  await reportTracker("write_rate", net, steps, [1], plant);
  const pending = net.pendingNow().filter((entry) => !isTurnPost(entry) && entry.type !== "eventsource").map((entry) => pendingLine(entry));
  const held = net.heldTurns().map((entry) => pendingLine(entry));
  const open = net.streamsOpen().map((entry) => entry.path);
  printVerdicts();
  await quit(app, launch, steps, QUIT_BOUND, "write_rate");
  printTrace(launch);
  return verdict(pending, open, held);
}

async function main(): Promise<void> {
  if (TURNS !== "node" && TURNS !== "window") throw new Error(`WRITE_TURNS=${String(process.env.WRITE_TURNS)}: "node" or "window"`);
  if (!Number.isInteger(WRITES) || WRITES < 4) throw new Error(`WRITES=${String(process.env.WRITES)}: four writes at least`);
  if (!Number.isInteger(PANES) || PANES < 1) throw new Error(`PANES=${String(process.env.PANES)}: one session pane at least, the writing one`);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const shots = join(__dirname, "..", "..", "runs", "packaged", `sprint-669-${stamp}-${PANES}-panes`);
  mkdirSync(shots, { recursive: true });
  // plantsBreaks: cleanup must not exit on the T4 breaks of the panes behind the editor; judgeBreaks reads every break.
  const launch = launchArgs({ plantsBreaks: true });
  plant = plantHang(launch);
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 2;
  try {
    code = await run(app, launch, shots);
  } catch (err) {
    console.error(`write_rate: FAIL (no verdict) — ${(err as Error).message}`);
    printVerdicts();
  } finally {
    await app.close().catch(() => undefined);
    plant?.stop();
    code = judgeBreaks(launch.state, code);
    launch.cleanup({ keep: code !== 0 });
  }
  process.exit(code);
}

void main();
