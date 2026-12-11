// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Closing a pane releases its requests, and a request has a deadline (sprint 673; connection-architecture refactor, stage 1;
// inventory gap row "closing a pane or window with requests in flight; no deadline"). Before sprint 692 no request the window sent had
// a deadline or a cancel. Now every request runs in its window host, which gives it a deadline from the call (web/transport/route_family.ts: a
// table per route family, none for the held turn POST and /language) and cancels the ones that only read when their pane closes (the
// host answers `closed` with what it cancelled, and the page writes REQUEST_CANCELLED from that). This gate is that claim's test. It joins
// gates:electron at milestone 1, with part 2 on.
//
// Sprint 692 retargeted it onto card 695's tracker (lib/window_load.ts `Network.watchClient`): the held request is a pane client's
// `fetchJson`, which Chromium no longer sees, so `seen`, `ended` and `occupancy` read the tracker's list (the client's calls, the page's
// network) and the trace. The host's socket to the daemon is cut by its abort, which the trace tag reports and
// harness/request_deadlines.ts shows at the socket (a stub daemon sees its connection cut); this gate cannot see the host's sockets.
//
// The held request. One the daemon takes a long time to answer and that does not end with the session: GET /api/session/<id>/language
// on a record large enough that the answer takes at least 10 s (the window asks it at attach). Closing a pane with a live session also
// sends POST .../end (App.tsx closePaneNow), which would end a held POST /turn and hide the result, so the held request is not a turn.
// Nothing is read from ~/.substrate*: the record is generated at gate time through the app's own daemon (deterministic driver, turns
// whose messages are long prose; the same method as language_load.ts, which exports nothing and runs itself on import, so the sizing
// is written again here) and removed with the launch.
//
// What it drives, in Electron from source: PANES (default 4) session panes whose turns stream (lib/window_load.ts startStreams, card
// 657's STREAM_COMMAND), and in order:
//   part 3 first, with window 1 idle: a second window (File > New Window) attaches the large session in its pane 1, its /language request
//     is held, and the window is reloaded with webContents.reload() (the call electron/main.ts:791 makes on a recovery). Within 2 s the old
//     page's stream and request must have ended (the reloaded page restores its pane and asks again, so the pool is not empty afterwards).
//   part 1: the large session is attached in a further pane of window 1 with the switch on; while its /language request is held the pane
//     closes (the menu item behind ⌘W, "menu-close-pane": the window's key path, since a gate's windows take no key focus). Within 2 s
//     the request must end in the window's network events (Playwright requestfailed or finished: an abort) and Chromium's occupancy must
//     fall by the stream and the request.
//   part 2, only with DEADLINE_MS set (the probe's value: 5000): /language has no deadline in the table, so the gate gives its family one
//     through `window.__routeDeadlines` (web/transport/route_family.ts), and the same request, with the pane left open, ends at the deadline
//     with the typed timeout (REQUEST_TIMED_OUT for the pane with route_family language and deadline_ms equal to DEADLINE_MS, in the
//     window's trace) and is not sent again in a loop. Unset, the gate says "deadline part skipped". What the pane draws for the
//     failure is not named anywhere yet (loadLanguage drops a failed answer without a mark); the gate prints the pane's state at the
//     timeout and asserts the trace tag.
// WINDOWS=1 is the control: one window, a session small enough that its /language answers at once, so no request is held; the pane
// closes, and the stream must be released within 2 s. It exits 0 today. WINDOWS=2 (default) holds the request and runs part 3.
//
// What it measures, each request named: the request, its age at the close, the occupancy before the close (the window's streams open and
// requests pending as the tracker reads them, and Chromium's connections, which the host's requests no longer use) and 2 s after, whether
// it ended, the /end the close sends (answered, not cancelled), and the trace's STREAM_CLOSED and PANE_CLOSED for the pane and
// REQUEST_CANCELLED (pane_closed, language) for the held read, with none for the /end.
//
// Both turn modes, as in cards 657, 664, 669 to 672: CLOSE_TURNS=node (default) starts each streaming turn from this process; CLOSE_TURNS=window
// sends it from the pane's input bar, so each running turn's POST holds a connection beside its stream (each pane then holds two of the six, so
// the pane that holds the request attaches only at PANES=1 today: at PANES=4 its own session manifest queues behind the pool and the gate says so, exit 2). Exit 0 pass, 1 a part missed with a
// request pending, 2 a failure with nothing pending or a premise that did not hold (the record too small to hold the request, a pane that did
// not close). T4 (electron/main/invariants) is counted and reported; any other INVARIANT_BROKEN fails the run (exit 2 when nothing else did).
//
// PANES runs 1 to 5. When the gate passes it runs itself at the larger PANES to name the smallest at which it fails; CLOSE_SWEEP=1 runs it
// at 1 to 5 and names the smallest that fails. Drivers are lib/window_load.ts, shared with connection_budget.ts, four_windows_load.ts
// and the load gates of cards 663 to 672. SHAKEOUT_APP=<Substrate.app> runs the bundle.
//
// Sprint 697: the gate reads the daemon's side. Cards 692 and 695 made the page's evidence (the tracker's entry, the trace tag) the
// host's own account of what it cancelled; none of it shows that the host's socket to the daemon was cut, which is the claim. A relay
// in front of daemon.sock (lib/window_load.ts `watchDaemon`, in place before the window's first request, as card 695's `plantHang`
// is) forwards every byte and records, per request, when it came, when the daemon first answered it, whether the answer was
// complete, and when the host closed its end of the connection (the relay closes its end to the daemon at that moment, so the
// daemon sees it close). For each of the three ways a request's holder goes away:
//   pane close  (part 1): every request of the pane's session the daemon held open when the pane closed has its connection cut within
//     RELEASE_BOUND, and the /end the close sent is answered by the daemon (status 200), not cut;
//   reload      (part 3): the same for the old page's requests when the window's page is reloaded (the window lives, no tag is written);
//   window close (part 4): the reloaded page's requests, with the window then closed (File > Close Window's own path, the window's close()),
//     are cut within RELEASE_BOUND and main writes one REQUEST_CANCELLED (window_closed) for each, by route family, to main.jsonl
//     (vocabulary 0.79; the window host reports what it held and main writes the tag, because the page is gone).
// Each part prints its per-request table: how long the request had been open at the close, how long after it the daemon saw the
// connection cut, and for a survivor its status. A request that stays open names itself in the failure ("the host did not cut its
// socket to the daemon"), exit 1.
//
// CLOSE_PLANT=abort is the planted fault: the host (a scratch copy of dist-main/, as card 668's HOST_PLANT=restart-all makes one)
// still answers each close with the list of what it cancelled, and the page still writes REQUEST_CANCELLED, but the host no longer
// aborts the request or ends the stream, so its socket to the daemon stays open. The page-side steps still pass; the daemon-side steps
// must fail naming the request. It exits 1 when the gate fails, 3 when it does not.
//
// Stage 4 note (done in sprint 692): the renderer shows no network event for a request the host owns; `seen` and `ended` read the
// tracker's entry for the request and the trace tags (REQUEST_CANCELLED, REQUEST_TIMED_OUT).
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { routeFamily } from "../../web/transport/route_family";
import { RequestCancelledReason, RequestTimedOutRouteFamily, Signal } from "../../web/vocabulary/signals.gen";
import { forEachJsonlLine } from "../library/trace_reading";
import { launchArgs, type Launch } from "../library/launch";
import { waitForApp } from "../library/window_reading";
import { scratchDir } from "../library/scratch_folders";
import {
  ATTACH_BOUND, READ_BOUND, Network, Steps, chromiumConnections, createSession, focusPane, isTurnPost, paneCount, paneState, pendingLine, reportTracker, sessionApi, timedOut,
  sleep, smallWorkspace, splitPane, startAttach, startStreams, until, watchDaemon, type DaemonWatch, type RelayRequest, type Session, type Tracked, type TurnStart,
} from "./lib/window_load";
const REPO_ROOT = join(__dirname, "..", "..");

const PANES = Number(process.env.PANES ?? 4);
const MAX_PANES = 5;
const WINDOWS = Number(process.env.WINDOWS ?? 2);
const TURNS = (process.env.CLOSE_TURNS ?? "node") as TurnStart;
const DEADLINE_MS = process.env.DEADLINE_MS ? Number(process.env.DEADLINE_MS) : null;
const PLANT = process.env.CLOSE_PLANT ?? "";
const PLANTS = ["", "abort"];
/** A closed pane's request ends, and the pool falls, within this (the card's bound). */
const RELEASE_BOUND = 2_000;
/** The request is held this long before the close, so its age at the close is a fact and not a race. */
const HOLD_MS = 1_000;
/** The record is sized so the first /language answer takes this long: 1.5 times the card's 10 s floor, and twice any deadline. */
const TARGET_S = Math.max(15, DEADLINE_MS === null ? 0 : Math.ceil((DEADLINE_MS * 2) / 1000));
const CAL_TURNS = 4;
const CAL_CHARS = 250_000;
const TURN_CHARS = 1_000_000;
const MAX_LISTED = 20;

const net = new Network();
let relay: DaemonWatch;
/** When the last `attachAndHold` started its attach: the daemon's requests of a pane's session from then on are that pane's. */
let attachedAt = 0;
const waiting = () => net.pendingNow().filter((entry) => !isTurnPost(entry)).map((entry) => pendingLine(entry));
const steps = new Steps(() => `${net.streamsOpen().length} streams open`, waiting);

let origin = "";
let port = "";

// ── the record ────────────────────────────────────────────────────────────────────────────────────

const LEXICON = ("the of and to in is that for it as was with be by on not he this are or his from at which but have an had they you were their one "
  + "all we can her has there been if more when will would who so no session record frame turn reply measure window stream pane").split(" ");

/** `chars` characters of seeded prose, so each turn differs and the text profiles as prose. */
function prose(chars: number, seed: number): string {
  let state = (Math.imul(seed + 1, 2654435761) >>> 0) || 1;
  const draw = () => { state ^= state << 13; state >>>= 0; state ^= state >>> 17; state ^= state << 5; state >>>= 0; return state; };
  let text = "";
  while (text.length < chars) {
    const words = Array.from({ length: 6 + (draw() % 13) }, () => { const pick = draw() % (LEXICON.length + 500); return pick < LEXICON.length ? LEXICON[pick] : `term${pick - LEXICON.length}`; });
    text += `${words.join(" ")}. `;
  }
  return text.slice(0, chars);
}

const languagePath = (session: string) => `/api/session/${encodeURIComponent(session)}/language`;

/** The route's answer time for `session`, asked from this process (outside every window's pool). */
async function languageMs(session: string): Promise<number> {
  const started = Date.now();
  const response = await fetch(origin + languagePath(session), { headers: { Origin: origin } });
  await response.text();
  if (response.status !== 200) throw new Error(`GET /language answered ${response.status}`);
  return Date.now() - started;
}

async function takeTurns(api: Session, session: string, turns: number, chars: number, seed: number): Promise<void> {
  for (let turn = 0; turn < turns; turn++) await api.post(`/api/session/${session}/turn`, { text: `turn ${turn}: ${prose(chars, seed + turn)}` });
}

/** A session whose first /language answer takes about TARGET_S seconds: the cost per sent character is measured on a small one first. */
async function largeSession(api: Session): Promise<string> {
  const cal = await createSession(api, "close-cancel-cal", smallWorkspace("close-cal"), false);
  await takeTurns(api, cal, CAL_TURNS, CAL_CHARS, 1_000);
  const calMs = await languageMs(cal);
  const usPerChar = (calMs * 1000) / (CAL_TURNS * CAL_CHARS);
  const turns = Math.max(CAL_TURNS, Math.ceil(((TARGET_S * 1_000_000) / usPerChar) / TURN_CHARS));
  const large = await createSession(api, "close-cancel-large", smallWorkspace("close-large"), false);
  const started = Date.now();
  await takeTurns(api, large, turns, TURN_CHARS, 50_000);
  console.log(`close_and_cancel: record — calibration ${CAL_TURNS} x ${CAL_CHARS} characters answered in ${calMs} ms (${usPerChar.toFixed(3)} us per sent character); the large session ${large}: ${turns} turns of ${TURN_CHARS} characters written in ${Date.now() - started} ms, sized for a ${TARGET_S} s answer`);
  return large;
}

/** A short session: its /language answers at once, so no request is held (the control). */
async function smallSession(api: Session): Promise<string> {
  const session = await createSession(api, "close-cancel-small", smallWorkspace("close-small"), false);
  await api.post(`/api/session/${session}/turn`, { text: "ok" });
  return session;
}

/** A short turn: the record grows, so its size, the key of the daemon's one shared computation, changes and the next /language is a new one. */
const grow = (api: Session, session: string) => api.post(`/api/session/${session}/turn`, { text: "ok" });

// ── the window's trace ────────────────────────────────────────────────────────────────────────────

interface TraceRecord { name: string; wall: string; pane_id: number | null; payload: Record<string, unknown> }

/** A window's trace file as written so far; empty before it exists. */
function traceOf(launch: Launch, windowId: number): TraceRecord[] {
  const traces = join(launch.state, "electron", "logs", "traces");
  if (!existsSync(traces)) return [];
  const file = join(traces, readdirSync(traces).sort().pop() as string, `window-${windowId}.jsonl`);
  if (!existsSync(file)) return [];
  const out: TraceRecord[] = [];
  forEachJsonlLine(file, (line) => { out.push(JSON.parse(line) as TraceRecord); });
  return out;
}

const tagged = (records: TraceRecord[], tag: Signal, pane: number) => records.filter((record) => record.name === String(tag) && record.pane_id === pane);

// ── the daemon's side (sprint 697) ────────────────────────────────────────────────────────────────

const routeOf = (request: RelayRequest) => request.path.split("?")[0];
const requestName = (request: RelayRequest) => `${request.method} ${routeOf(request)}`;

/** The daemon's requests of `session` sent at or after `since` that it has not finished with: no complete answer, no cut. */
function daemonOpen(session: string, since: number): RelayRequest[] {
  const base = `/api/session/${encodeURIComponent(session)}`;
  return relay.open().filter((request) => request.seenAt >= since && (request.path === base || request.path.startsWith(`${base}/`) || request.path.startsWith(`${base}?`)));
}

/** One row of the per-request table: the request, how long it had been open at the action, when the daemon saw its connection cut. */
function tableRow(part: string, action: string, request: RelayRequest, at: number): string {
  const cut = request.cutAt === null ? "NOT cut" : `cut ${request.cutAt - at} ms after the ${action}`;
  const answered = request.answeredAt === null ? "unanswered" : `answered ${request.answeredAt - request.seenAt} ms after it was sent${request.status === null ? "" : `, status ${request.status}`}`;
  return `close_and_cancel: daemon side, ${part} — ${requestName(request)} | connection ${request.connection} | open ${at - request.seenAt} ms at the ${action} | ${cut} | ${answered}`;
}

/** The step that each request the daemon held open at `at` had its connection cut within RELEASE_BOUND of it. `open` is read just
 *  before the action, so a request the action itself starts is not in it. */
async function daemonSawCut(part: string, action: string, open: RelayRequest[], at: number): Promise<void> {
  await steps.step(`${part}: the daemon saw the connection of each of its ${open.length} open request(s) close within ${RELEASE_BOUND} ms of the ${action}`, RELEASE_BOUND, async () => {
    if (open.length === 0) throw new Error(`the daemon held no open request of the session when the ${action} came, so nothing was shown cut`);
    const uncut = () => open.filter((request) => request.cutAt === null);
    await until("the daemon's sockets cut", Math.max(0, at + RELEASE_BOUND - Date.now()), () => Promise.resolve(uncut()), (left) => left.length === 0)
      .catch(() => { throw new Error(`${uncut().map((request) => `${requestName(request)} (connection ${request.connection}, open ${at - request.seenAt} ms at the ${action}) is still open ${Date.now() - at} ms after it`).join("; ")}: the host did not cut its socket to the daemon`); });
  });
  for (const request of open) console.log(tableRow(part, action, request, at));
}

// ── what the window did, and the pool ─────────────────────────────────────────────────────────────

interface Occupancy { chromium: number; streams: number; pending: number }

/** What the window holds open: its streams and its other requests as the tracker reads them (the client's calls and the page's network), and
 *  Chromium's connections to the daemon, which only the page's own loads use now. */
function occupancy(win: number): Occupancy {
  return { chromium: chromiumConnections(port), streams: net.streamsOpen(win).length, pending: net.pendingNow(win).filter((entry) => !isTurnPost(entry)).length };
}

const holding = (pool: Occupancy) => pool.streams + pool.pending;
const occupancyText = (pool: Occupancy) => `${pool.streams} stream(s) open in the window, ${pool.pending} other request(s) pending, ${pool.chromium} Chromium connection(s) to the daemon`;

/** The window's /language request of `session` sent at or after `since`, as the tracker read it at the client boundary. */
const seen = (win: number, session: string, since: number): Tracked | undefined =>
  net.tracked.find((entry) => entry.win === win && entry.method === "GET" && entry.path === languagePath(session) && entry.t0 >= since);

/** A request has ended when the window saw it finish or fail; one the window never saw is not held. */
const ended = (entry: Tracked | undefined) => entry === undefined || entry.tEnd !== null;

const requestLine = (entry: Tracked | undefined) => (entry ? `${entry.method} ${entry.path}` : "no /language request");

async function menu(app: ElectronApplication, id: string): Promise<void> {
  await app.evaluate(({ Menu }, itemId) => { Menu.getApplicationMenu()?.getMenuItemById(itemId)?.click(); }, id);
}

/** Attaches `session` in pane `pane` of `win` and waits for its /language request to be sent; held for HOLD_MS when `held`. */
async function attachAndHold(win: Page, no: number, pane: number, session: string, held: boolean): Promise<Tracked | undefined> {
  const since = Date.now();
  attachedAt = since;
  if (pane > 1) await splitPane(win, pane);
  await startAttach(win, pane, session);
  await steps.step(`premise: w${no} pane ${pane} attaches ${held ? "the large" : "the small"} session`, ATTACH_BOUND, async () => {
    await until(`w${no} pane ${pane} bound`, ATTACH_BOUND, () => paneState(win, pane), (state) => state?.sessionId === session);
  });
  // The window asks /language 200 ms after the attach (refreshLanguage's debounce); the control waits for it too, and is not failed by its absence.
  const entry = await until(`w${no} pane ${pane}'s /language request sent`, held ? ATTACH_BOUND : 1_500, () => Promise.resolve(seen(no, session, since)), (found) => found !== undefined).catch(() => undefined);
  if (held) {
    await steps.step(`premise: w${no} pane ${pane}'s /language request is held ${HOLD_MS} ms`, ATTACH_BOUND + HOLD_MS, async () => {
      if (!entry) throw new Error(`no GET ${languagePath(session)} was sent from the window within ${ATTACH_BOUND} ms of the attach`);
      await sleep(HOLD_MS);
      if (entry.tResponse !== null) throw new Error(`the request was answered ${entry.tResponse - entry.t0} ms after it was sent: the record is too small for this machine (the answer was to take about ${TARGET_S} s)`);
    });
  }
  return entry;
}

// ── part 3: a window reload ───────────────────────────────────────────────────────────────────────

async function openSecondWindow(app: ElectronApplication): Promise<{ page: Page; id: number }> {
  const arrived = new Promise<Page>((resolve) => app.once("window", resolve));
  await menu(app, "menu-new-window");
  const page = await arrived;
  net.watch(page, origin, 2);
  await net.watchClient(page, 2);
  await waitForApp(page);
  const handle = await app.browserWindow(page);
  const id = await handle.evaluate((window) => (window as unknown as { id: number }).id);
  await handle.evaluate((window) => (window as unknown as { setContentSize(width: number, height: number): void }).setContentSize(1512, 945));
  return { page, id };
}

async function reloadReleases(app: ElectronApplication, launch: Launch, api: Session, large: string): Promise<void> {
  const second = await openSecondWindow(app);
  await grow(api, large);
  const base = occupancy(1).chromium;
  const entry = await attachAndHold(second.page, 2, 1, large, true);
  const before = occupancy(2);
  // What the page had in flight when it was reloaded: its record stream and its held request. The reloaded page restores its pane and
  // asks again, so the pool is full again afterwards; what the reload must release is the old page's own connections.
  const old = net.tracked.filter((item) => item.win === 2 && item.tEnd === null && (item.type === "eventsource" || item.path === languagePath(large)));
  // Closing the old page's ports ends what the host holds for it (the pane link's close cancels a read, as the window link's cancels all); the
  // tracker marks the old document's entries ended at the reload, so this step reads the page's own end, not the host's.
  const daemonOpenAtReload = daemonOpen(large, attachedAt);
  const startedAt = Date.now();
  await app.evaluate(({ BrowserWindow }, id) => { BrowserWindow.fromId(id)?.webContents.reload(); }, second.id);
  await steps.step(`part 3: reloading the window that holds ${requestLine(entry)} ends the old page's ${old.length} connection(s) within ${RELEASE_BOUND} ms`, RELEASE_BOUND, async () => {
    const open = () => old.filter((item) => item.tEnd === null);
    await until("the old page's requests ended", RELEASE_BOUND, () => Promise.resolve(open()), (still) => still.length === 0)
      .catch(() => { throw new Error(`${open().map((item) => `${item.method} ${item.path} pending ${Date.now() - item.t0} ms`).join(", ")} still open ${RELEASE_BOUND} ms after the reload; Chromium held ${base} before the window attached, ${before.chromium} with it holding ${old.length}, ${chromiumConnections(port)} after (${occupancyText(occupancy(2))})`); });
    console.log(`close_and_cancel: part 3 — ${requestLine(entry)} held ${startedAt - (entry?.t0 ?? startedAt)} ms at the reload; the old page's ${old.length} connection(s) ended ${Math.max(...old.map((item) => (item.tEnd ?? startedAt) - startedAt))} ms after it; Chromium connections: ${base} before the window attached, ${before.chromium} holding them, ${chromiumConnections(port)} after (the reloaded page restores its pane and asks again)`);
  });
  await daemonSawCut("part 3", "reload", daemonOpenAtReload, startedAt);
  await windowCloseReleases(app, launch, second, large, startedAt);
  net.markClosed(2);
  await until("window 2's connections released", READ_BOUND, () => Promise.resolve(chromiumConnections(port)), (count) => count <= base).catch(() => undefined);
}

// ── part 4: closing the window (sprint 697) ───────────────────────────────────────────────────────

interface MainRecord { name: string; window_id: number | null; payload: Record<string, unknown> }

/** The launch's main.jsonl as written so far. */
function mainTrace(launch: Launch): MainRecord[] {
  const traces = join(launch.state, "electron", "logs", "traces");
  if (!existsSync(traces)) return [];
  const file = join(traces, readdirSync(traces).sort().pop() as string, "main.jsonl");
  if (!existsSync(file)) return [];
  const out: MainRecord[] = [];
  forEachJsonlLine(file, (line) => { out.push(JSON.parse(line) as MainRecord); });
  return out;
}

const windowClosedTags = (launch: Launch, windowId: number) => mainTrace(launch).filter((record) => record.name === String(Signal.REQUEST_CANCELLED) && record.window_id === windowId && record.payload.reason === String(RequestCancelledReason.WINDOW_CLOSED));

const families = (names: string[]) => [...names].sort().join(", ") || "none";

/** The reloaded page of window `second` has restored its pane and asks again: the window then closes. The daemon sees each of its open
 *  requests cut, and main's trace holds one REQUEST_CANCELLED (window_closed) for each, by route family. After the reload and before the
 *  close, main has written none: a page that navigated closes its ports as a closed window's do, and its window lives. */
async function windowCloseReleases(app: ElectronApplication, launch: Launch, second: { page: Page; id: number }, session: string, reloadedAt: number): Promise<void> {
  const mine = () => daemonOpen(session, reloadedAt);
  const restored = await steps.step("part 4: the reloaded page of window 2 asks the daemon again (its stream and its /language request)", ATTACH_BOUND, async () => {
    await until("the reloaded page's requests", ATTACH_BOUND, () => Promise.resolve(mine().map((request) => routeFamily(request.path))), (found) => found.includes(RequestTimedOutRouteFamily.STREAM) && found.includes(RequestTimedOutRouteFamily.LANGUAGE));
    await sleep(HOLD_MS);
  });
  if (!restored) { await closeWindow(app, second); return; }
  const before = windowClosedTags(launch, second.id);
  await steps.step("part 4: the reload wrote no REQUEST_CANCELLED (window_closed) for window 2", 0, () => {
    if (before.length > 0) return Promise.reject(new Error(`main.jsonl holds ${before.length} REQUEST_CANCELLED (window_closed) for window ${second.id} before the window closed (${families(before.map((record) => String(record.payload.route_family)))}); the reload cancelled them and the window lives`));
    return Promise.resolve();
  });
  const open = mine();
  const closedAt = Date.now();
  await closeWindow(app, second);
  await daemonSawCut("part 4", "window close", open, closedAt);
  await steps.step(`part 4: main wrote one REQUEST_CANCELLED (window_closed) for each of the ${open.length} request(s) the window held, by route family, within ${RELEASE_BOUND} ms`, RELEASE_BOUND, async () => {
    const expected = open.map((request) => routeFamily(request.path));
    await until("the tags in main.jsonl", Math.max(0, closedAt + RELEASE_BOUND - Date.now()), () => Promise.resolve(windowClosedTags(launch, second.id)), (tags) => tags.length >= expected.length)
      .catch(() => { throw new Error(`main.jsonl holds ${windowClosedTags(launch, second.id).length} REQUEST_CANCELLED (window_closed) for window ${second.id} ${Date.now() - closedAt} ms after the close; the daemon held ${expected.length} (${families(expected)})`); });
    const written = windowClosedTags(launch, second.id).map((record) => String(record.payload.route_family));
    console.log(`close_and_cancel: part 4 — the daemon held ${expected.length} request(s) open at the window close (${families(expected)}); main.jsonl holds ${written.length} REQUEST_CANCELLED (window_closed) for window ${second.id} (${families(written)}), each with window_id ${second.id} and no pane_id`);
    if (families(written) !== families(expected)) throw new Error(`the tags name route families ${families(written)}, the daemon held ${families(expected)}`);
    const wrong = windowClosedTags(launch, second.id).filter((record) => record.payload.window_id !== second.id || "pane_id" in record.payload);
    if (wrong.length > 0) throw new Error(`${wrong.length} tag(s) with a payload other than window_id ${second.id} and no pane_id: ${JSON.stringify(wrong[0].payload)}`);
  });
}

async function closeWindow(app: ElectronApplication, second: { page: Page; id: number }): Promise<void> {
  const handle = await app.browserWindow(second.page);
  await handle.evaluate((window) => { (window as unknown as { close(): void }).close(); });
  await until("window 2 closed", READ_BOUND, () => Promise.resolve(second.page.isClosed()), (closed) => closed);
}

// ── part 1: closing a pane ────────────────────────────────────────────────────────────────────────

/** `languageHeld`: the pane's /language requests the tracker read unanswered at the close (the attach's, and with turns sent from the window
 *  the `Returned` that follows each turn asks again: the daemon shares one computation, so each stays held). */
interface Closed { pane: number; session: string; entry: Tracked | undefined; held: boolean; languageHeld: number }

async function closeReleases(app: ElectronApplication, win: Page, session: string, held: boolean): Promise<Closed> {
  const pane = (await paneCount(win)) + 1;
  const entry = await attachAndHold(win, 1, pane, session, held);
  await focusPane(win, pane);
  const before = occupancy(1);
  const sender = `pane ${pane}`;
  const languageHeld = net.tracked.filter((item) => item.win === 1 && item.path === languagePath(session) && item.sender === sender && item.tEnd === null).length;
  const ageAtClose = entry ? Date.now() - entry.t0 : 0;
  const daemonOpenAtClose = daemonOpen(session, attachedAt);
  const closedAt = Date.now();
  await menu(app, "menu-close-pane");
  const gone = await steps.step(`premise: ⌘W closes pane ${pane}`, RELEASE_BOUND, async () => { await until(`${pane - 1} panes drawn`, RELEASE_BOUND, () => paneCount(win), (shown) => shown === pane - 1); });
  const left = () => Math.max(0, closedAt + RELEASE_BOUND - Date.now());
  const detail = (now: Occupancy) => `${requestLine(entry)}, age at the close ${ageAtClose} ms, ${entry && entry.tEnd === null ? `still pending ${Date.now() - entry.t0} ms after the send` : "ended"}; occupancy before the close: ${occupancyText(before)}; after: ${occupancyText(now)}`;
  if (gone) {
    await steps.step(`part 1: closing pane ${pane} ends its ${held ? "held " : ""}/language request within ${RELEASE_BOUND} ms`, RELEASE_BOUND, async () => {
      await until("the request ended", left(), () => Promise.resolve(ended(entry)), (done) => done).catch(() => { throw new Error(`the request did not end in ${RELEASE_BOUND} ms: ${detail(occupancy(1))}`); });
    });
    // The pane's stream goes with it; a held request goes too.
    const fall = held ? 2 : 1;
    await steps.step(`part 1: closing pane ${pane} frees its stream${held ? " and its request" : ""} within ${RELEASE_BOUND} ms`, RELEASE_BOUND, async () => {
      let now = before;
      await until("what the window holds fell", left(), () => { now = occupancy(1); return Promise.resolve(holding(before) - holding(now)); }, (dropped) => dropped >= fall)
        .catch(() => { throw new Error(`what the window holds fell by ${holding(before) - holding(now)}, not by ${fall}: ${detail(now)}`); });
    });
    if (held) await daemonSawCut("part 1", "pane close", daemonOpenAtClose, closedAt);
    // The daemon's side of the /end the close sent: answered with 200, not cut.
    await steps.step(`part 1: the daemon answered the /end of pane ${pane} (status 200) and its connection was not cut`, RELEASE_BOUND + 2_000, async () => {
      const base = `/api/session/${encodeURIComponent(session)}/end`;
      const end = () => relay.requests.find((request) => request.method === "POST" && request.path === base && request.seenAt >= closedAt - 50);
      await until("the daemon's answer to /end", closedAt + RELEASE_BOUND + 2_000 - Date.now(), () => Promise.resolve(end()), (found) => found !== undefined && found.answeredAt !== null)
        .catch(() => { const found = end(); throw new Error(found ? `the daemon has not answered ${requestName(found)} (connection ${found.connection}) ${Date.now() - found.seenAt} ms after it was sent${found.cutAt === null ? "" : `; the host cut its connection ${found.cutAt - found.seenAt} ms after it was sent`}` : "the daemon saw no POST /end after the pane's close"); });
      const found = end() as RelayRequest;
      console.log(tableRow("part 1", "pane close", found, closedAt));
      if (found.status !== 200 || found.cutAt !== null) throw new Error(`${requestName(found)}: status ${String(found.status)}, ${found.cutAt === null ? "not cut" : "cut by the host"}; the /end completes on its pane's close`);
    });
    // ⌘W posts `/end` and drops the pane in one tick: the end is a request that can change the session, so the close does not cancel it.
    const sender = `pane ${pane}`;
    await steps.step(`part 1: the /end sent as pane ${pane} closed is answered, not cancelled`, RELEASE_BOUND + 2_000, async () => {
      const end = () => net.tracked.find((item) => item.win === 1 && item.method === "POST" && item.path === `/api/session/${session}/end` && item.sender === sender);
      await until("the /end settled", RELEASE_BOUND + 2_000, () => Promise.resolve(end()), (found) => found !== undefined && found.tEnd !== null)
        .catch(() => { throw new Error(`no /end from ${sender} settled: ${JSON.stringify(end() ?? null)}`); });
      if (end()?.outcome !== "ok") throw new Error(`the /end ended ${String(end()?.outcome)}`);
    });
  }
  console.log(`close_and_cancel: part 1 — ${requestLine(entry)}: age at the close ${ageAtClose} ms; occupancy before the close: ${occupancyText(before)}; ${RELEASE_BOUND} ms after: ${occupancyText(occupancy(1))}`);
  return { pane, session, entry, held, languageHeld };
}

// ── part 2: the deadline ──────────────────────────────────────────────────────────────────────────

async function deadlineHolds(win: Page, api: Session, large: string, launch: Launch, windowId: number): Promise<void> {
  if (DEADLINE_MS === null) {
    console.log("close_and_cancel: deadline part skipped (DEADLINE_MS is unset: the value stage 4's deadline card names)");
    return;
  }
  const deadline = DEADLINE_MS;
  await grow(api, large);
  const pane = (await paneCount(win)) + 1;
  // /language has no deadline in the table: this part gives its family one, as the table is the page's own and on window.__routeDeadlines.
  await win.evaluate(`window.__routeDeadlines.language = ${deadline}`);
  const entry = await attachAndHold(win, 1, pane, large, true);
  const sentAt = entry?.t0 ?? Date.now();
  const timedOut = () => tagged(traceOf(launch, windowId), Signal.REQUEST_TIMED_OUT, pane);
  await steps.step(`part 2: the held /language request ends at the ${deadline} ms deadline with the typed timeout`, deadline + RELEASE_BOUND, async () => {
    await until("REQUEST_TIMED_OUT in the window's trace", deadline + RELEASE_BOUND - (Date.now() - sentAt), () => Promise.resolve(timedOut()), (records) => records.length > 0)
      .catch(() => { throw new Error(`no REQUEST_TIMED_OUT for pane ${pane} ${Date.now() - sentAt} ms after the send (deadline ${deadline} ms); ${requestLine(entry)} ${entry && entry.tEnd === null ? `still pending ${Date.now() - entry.t0} ms` : "ended"}`); });
    const record = timedOut()[0];
    const at = Date.parse(record.wall) - sentAt;
    if (record.payload.route_family !== "language") throw new Error(`REQUEST_TIMED_OUT names route_family ${String(record.payload.route_family)}, not language`);
    if (record.payload.deadline_ms !== deadline) throw new Error(`REQUEST_TIMED_OUT names deadline_ms ${String(record.payload.deadline_ms)}, not ${deadline}`);
    if (Math.abs(at - deadline) > RELEASE_BOUND) throw new Error(`REQUEST_TIMED_OUT was written ${at} ms after the send, not within ${RELEASE_BOUND} ms of the ${deadline} ms deadline`);
    console.log(`close_and_cancel: part 2 — REQUEST_TIMED_OUT for pane ${pane} written ${at} ms after the send (deadline ${deadline} ms, route_family ${String(record.payload.route_family)})`);
  });
  await steps.step("part 2: the timed-out request is not sent again in a loop", deadline + RELEASE_BOUND, async () => {
    await sleep(deadline);
    const sent = net.tracked.filter((item) => item.win === 1 && item.method === "GET" && item.path === languagePath(large) && item.t0 >= sentAt).length;
    const timeouts = timedOut().length;
    console.log(`close_and_cancel: part 2 — pane ${pane}'s state after the timeout: ${JSON.stringify(await paneState(win, pane))}; ${sent} /language request(s) seen from the window, ${timeouts} REQUEST_TIMED_OUT in the trace over ${Date.now() - sentAt} ms`);
    if (sent > 1 || timeouts > 1) throw new Error(`${sent} /language request(s) and ${timeouts} REQUEST_TIMED_OUT for pane ${pane} in ${Date.now() - sentAt} ms: the request is retried`);
  });
  await win.evaluate("window.__routeDeadlines.language = null");
}

// ── the planted fault (CLOSE_PLANT=abort) ─────────────────────────────────────────────────────────

/** A folder that launches like the repository does (package.json names dist-main/main.js) with the window host's two cancels removed
 *  from a copy of dist-main/window_host/main.js: a closing pane's requests are still listed as cancelled and answered `closed`, but the
 *  request is not aborted and the stream is not ended, so the host's socket to the daemon stays open. */
function plantedApp(): string {
  if (process.env.SHAKEOUT_APP) throw new Error("CLOSE_PLANT does not support SHAKEOUT_APP: the plant edits dist-main/window_host/main.js");
  const root = scratchDir("close-cancel-plant-");
  const ui = join(root, "substrate-ui");
  mkdirSync(ui);
  cpSync(join(REPO_ROOT, "dist-main"), join(ui, "dist-main"), { recursive: true });
  const host = join(ui, "dist-main", "window_host", "main.js");
  let src = readFileSync(host, "utf8");
  const ABORT = /held\.abort\.abort\(([^;]*)\);/g;
  const END = /stream\.handle\?\.cancel\(why\);/g;
  if ((src.match(ABORT) ?? []).length !== 1 || (src.match(END) ?? []).length !== 1) throw new Error("plant: the host's cancel of a held request and of a stream are not in dist-main/window_host/main.js exactly once each; the plant needs its edit points updated");
  src = src.replace(ABORT, "/* planted: the request is not aborted */").replace(END, "/* planted: the stream is not ended */");
  writeFileSync(host, src);
  cpSync(join(REPO_ROOT, "package.json"), join(ui, "package.json"));
  const skip = new Set(["dist-main", "package.json", ".git", "runs", "dist-electron", "dist-electron-next", "coverage", "reports"]);
  for (const name of readdirSync(REPO_ROOT)) if (!skip.has(name)) symlinkSync(join(REPO_ROOT, name), join(ui, name));
  symlinkSync(join(REPO_ROOT, "..", "substrate"), join(root, "substrate"));
  return ui;
}

// ── the trace after the app has closed ────────────────────────────────────────────────────────────

function traceChecks(launch: Launch, windowId: number, closed: Closed | null): void {
  if (!closed) return;
  const records = traceOf(launch, windowId);
  const streamClosed = records.filter((record) => record.name === String(Signal.STREAM_CLOSED) && record.payload.session_id === closed.session);
  const paneClosed = tagged(records, Signal.PANE_CLOSED, closed.pane);
  const cancelled = tagged(records, Signal.REQUEST_CANCELLED, closed.pane);
  const ofFamily = (family: string) => cancelled.filter((record) => record.payload.route_family === family && record.payload.reason === "pane_closed");
  console.log(`close_and_cancel: trace — PANE_CLOSED for pane ${closed.pane} ${paneClosed.length}; STREAM_CLOSED for its session ${streamClosed.length} (reported, not judged: closePaneNow drops the controller, whose stream closes without closeStreamOnEnd, so the tag is not written for a closed pane today); REQUEST_CANCELLED for pane ${closed.pane} ${cancelled.length} (${cancelled.map((record) => String(record.payload.route_family)).join(", ") || "none"})`);
  const verdict = (name: string, holds: boolean, why: string) => steps.verdicts.push({ name, bound: 0, ms: 0, ok: holds, why, streams: "" });
  verdict(`the trace holds PANE_CLOSED for pane ${closed.pane}`, paneClosed.length === 1, `window-${windowId}.jsonl holds ${paneClosed.length}`);
  // The host owns the request, so its account of the cancel is the evidence; the /end the close sent is session-family and must not be in it.
  if (closed.held) {
    verdict(`the trace holds one REQUEST_CANCELLED (pane_closed, language) for each of pane ${closed.pane}'s ${closed.languageHeld} held /language request(s)`, closed.languageHeld >= 1 && ofFamily("language").length === closed.languageHeld, `window-${windowId}.jsonl holds ${ofFamily("language").length} of ${cancelled.length}`);
    verdict(`the trace holds no REQUEST_CANCELLED for the /end of pane ${closed.pane}`, ofFamily("session").length === 0, `window-${windowId}.jsonl holds ${ofFamily("session").length}`);
  }
}

// ── the run, the verdicts, the exit code ──────────────────────────────────────────────────────────

async function run(app: ElectronApplication, launch: Launch): Promise<{ pending: string[]; closed: Closed | null; windowId: number }> {
  const win = await app.firstWindow({ timeout: 30_000 });
  // Before the page's own scripts run where they can: the window's requests are the host's, and the tracker reads them at the client.
  await net.watchClient(win, 1);
  await waitForApp(win);
  win.setDefaultTimeout(10_000);
  const handle = await app.browserWindow(win);
  await handle.evaluate((window) => (window as unknown as { setContentSize(width: number, height: number): void }).setContentSize(1512, 945));
  const windowId = await handle.evaluate((window) => (window as unknown as { id: number }).id);
  origin = new URL(win.url()).origin;
  port = new URL(origin).port;
  net.watch(win, origin, 1);
  const api = sessionApi(origin);
  const held = WINDOWS >= 2;
  const target = held ? await largeSession(api) : await smallSession(api);
  const streaming = await Promise.all(Array.from({ length: PANES }, (_, index) => createSession(api, `close-cancel-${index + 1}`, smallWorkspace(`close${index + 1}`), true)));
  // Part 3 runs with window 1 idle: a gate's windows take no key focus, so ⌘W reaches the window main calls current, which is the last
  // one made; with window 2 closed again it is window 1.
  if (held) await reloadReleases(app, launch, api, target);
  await startStreams(win, api, steps, streaming, "", TURNS);
  if (held) await grow(api, target);
  console.log(`close_and_cancel: pool — ${PANES} streaming pane(s), turns from the ${TURNS}: ${occupancyText(occupancy(1))}`);
  const closed = await closeReleases(app, win, target, held);
  if (held) await deadlineHolds(win, api, target, launch, windowId);
  // The close's own POST .../end is short; the requests listed as pending are the ones that outlived it.
  await until("the end requests answered", 3_000, () => Promise.resolve(net.pendingNow().filter((entry) => entry.method === "POST" && entry.path.endsWith("/end"))), (open) => open.length === 0).catch(() => undefined);
  // Part 2 gives /language a deadline on purpose and expects it to fire (REQUEST_TIMED_OUT, judged by its own step); that one request is not a held request.
  await reportTracker("close_and_cancel", net, steps, [1], relay, (entry) => DEADLINE_MS !== null && timedOut(entry) && entry.path === languagePath(target));
  return { pending: waiting(), closed, windowId };
}

function printVerdicts(): void {
  console.log("close_and_cancel: step | bound ms | took ms | verdict");
  for (const verdict of steps.verdicts) console.log(`  ${verdict.name} | ${verdict.bound} | ${verdict.ms} | ${verdict.ok ? "ok" : `MISSED: ${verdict.why}`}`);
}

function byRoute(lines: string[]): string {
  const counts = new Map<string, number>();
  for (const line of lines) {
    const route = line.split(" (")[0].replace(/\/(session|records)\/[^/?]+/, "/$1/<id>").replace(/\?.*$/, "");
    counts.set(route, (counts.get(route) ?? 0) + 1);
  }
  return Array.from(counts).sort((a, b) => b[1] - a[1]).map(([route, count]) => `${count} x ${route}`).join(", ");
}

function passLine(): string {
  const what = WINDOWS >= 2
    ? `closing a pane cancelled its held request (REQUEST_CANCELLED from the host) and left its /end answered, within ${RELEASE_BOUND} ms, a reloaded window freed its connections within ${RELEASE_BOUND} ms, ${DEADLINE_MS === null ? "deadline part skipped" : `the request ended at the ${DEADLINE_MS} ms deadline with the typed timeout`}`
    : `closing a pane freed its stream within ${RELEASE_BOUND} ms, no request held (control)`;
  return `close_and_cancel: ok — ${what}; ${PANES} streaming pane(s), turns from the ${TURNS}.`;
}

function printFailure(pending: string[], missed: Steps["verdicts"], kind: string): void {
  console.error(`close_and_cancel: FAIL (${kind}) — ${missed.length} step(s) missed with ${PANES} streaming pane(s), turns from the ${TURNS}; ${pending.length} request(s) still pending`);
  if (pending.length) console.error(`  pending at the end by route: ${byRoute(pending)}`);
  for (const line of pending.slice(0, MAX_LISTED)) console.error(`  pending: ${line}`);
  for (const verdict of missed) console.error(`  missed: ${verdict.name} (bound ${verdict.bound} ms): ${verdict.why}${verdict.pending?.length ? `; ${verdict.pending.length} waiting then (${byRoute(verdict.pending)})` : ""}`);
}

/** 0 pass; 1 a part missed with a request pending; 2 a premise missed, or a failure with nothing pending. */
function finish(pending: string[]): number {
  const missed = steps.verdicts.filter((verdict) => !verdict.ok);
  if (missed.length === 0) {
    console.log(passLine());
    return 0;
  }
  const premise = missed.some((verdict) => verdict.name.startsWith("premise"));
  const stuck = pending.length > 0 || missed.some((verdict) => (verdict.pending ?? []).length > 0 || verdict.name.includes("the daemon saw the connection"));
  printFailure(pending, missed, premise ? "a premise did not hold" : stuck ? "requests pending" : "nothing pending");
  if (premise) return 2;
  return stuck ? 1 : 2;
}

/** T4 is counted and reported; any other break fails a run that otherwise passed. */
function judgeBreaks(state: string, code: number): number {
  const traces = join(state, "electron", "logs", "traces");
  const broken: { rule: string; pane: number | null }[] = [];
  if (existsSync(traces)) {
    for (const boot of readdirSync(traces)) {
      const file = join(traces, boot, "main.jsonl");
      if (!existsSync(file)) continue;
      forEachJsonlLine(file, (line) => {
        if (!line.includes('"INVARIANT_BROKEN"')) return;
        const payload = (JSON.parse(line) as { payload: { rule: string; context: { state: { pane_id?: number | null } } } }).payload;
        broken.push({ rule: payload.rule, pane: payload.context.state.pane_id ?? null });
      });
    }
  }
  const t4 = broken.filter((entry) => entry.rule === "T4");
  const other = broken.filter((entry) => entry.rule !== "T4");
  console.log(`close_and_cancel: INVARIANT_BROKEN in main.jsonl: ${t4.length} T4${t4.length ? ` (panes ${t4.map((entry) => String(entry.pane)).join(", ")})` : ""}; ${other.length} other${other.length ? `: ${other.map((entry) => `${entry.rule} pane ${String(entry.pane)}`).join(", ")}` : ""}`);
  return other.length > 0 && code === 0 ? 2 : code;
}

/** This gate at `panes` in a child process, in the same turn mode; its exit code and the line that says why. */
function runAt(panes: number): { code: number; tail: string } {
  const child = spawnSync("npx", ["tsx", __filename], { env: { ...process.env, PANES: String(panes), CLOSE_CHILD: "1", CLOSE_SWEEP: "" }, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, timeout: 30 * 60_000 });
  const lines = `${child.stdout}${child.stderr}`.split("\n").filter((line) => /close_and_cancel: (ok|FAIL)/.test(line));
  return { code: child.status ?? 2, tail: lines[lines.length - 1] ?? "no verdict line" };
}

/** The smallest PANES from `from` to MAX_PANES at which the gate does not pass, or null. */
function smallestFailing(from: number): number | null {
  for (let panes = from; panes <= MAX_PANES; panes++) {
    const result = runAt(panes);
    console.log(`close_and_cancel: sweep — PANES=${panes}: exit ${result.code}; ${result.tail}`);
    if (result.code !== 0) return panes;
  }
  return null;
}

async function drive(launch: Launch): Promise<number> {
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let outcome: { pending: string[]; closed: Closed | null; windowId: number } = { pending: [], closed: null, windowId: 1 };
  try {
    outcome = await run(app, launch);
  } catch (err) {
    console.error(`close_and_cancel: FAIL (no verdict) — ${(err as Error).message}`);
    steps.verdicts.push({ name: "premise: the run reached its end", bound: 0, ms: 0, ok: false, why: (err as Error).message.split("\n")[0], streams: "", pending: waiting() });
    outcome.pending = waiting();
  } finally {
    await app.close().catch(() => undefined);
  }
  try {
    traceChecks(launch, outcome.windowId, outcome.closed);
    printVerdicts();
    return finish(outcome.pending);
  } catch (err) {
    console.error(`close_and_cancel: FAIL (no verdict) — ${(err as Error).message}`);
    printVerdicts();
    return 2;
  }
}

function checkEnvironment(): void {
  if (TURNS !== "node" && TURNS !== "window") throw new Error(`CLOSE_TURNS=${String(process.env.CLOSE_TURNS)}: "node" or "window"`);
  if (!Number.isInteger(PANES) || PANES < 1 || PANES > MAX_PANES) throw new Error(`PANES=${String(process.env.PANES)}: 1 to ${MAX_PANES}`);
  if (WINDOWS !== 1 && WINDOWS !== 2) throw new Error(`WINDOWS=${String(process.env.WINDOWS)}: 1 (the control, no held request) or 2`);
  if (DEADLINE_MS !== null && !(DEADLINE_MS > 0)) throw new Error(`DEADLINE_MS=${String(process.env.DEADLINE_MS)}: milliseconds`);
}

function sweep(): never {
  const failing = smallestFailing(1);
  console.log(`close_and_cancel: sweep — ${failing === null ? `the gate passes at every PANES from 1 to ${MAX_PANES}` : `the smallest PANES at which the gate does not pass is ${failing}`} (turns from the ${TURNS}, WINDOWS=${WINDOWS})`);
  process.exit(failing === null ? 0 : 1);
}

/** With CLOSE_PLANT set, launches the scratch copy of the app whose window host leaves its sockets open. */
function plantLaunch(launch: Launch): void {
  if (!PLANT) return;
  launch.options = { ...launch.options, args: [plantedApp(), ...launch.options.args.slice(1)] };
}

/** A planted run ends here: exit 1 when the gate failed, as it must, 3 when it passed. */
function endPlantedRun(code: number): void {
  if (!PLANT) return;
  console.log(`close_and_cancel: planted fault (${PLANT}) — the gate ${code === 0 ? "PASSED, so it does not see the host leave a socket open" : `failed with exit ${code}, as it must`}`);
  process.exit(code === 0 ? 3 : code);
}

async function main(): Promise<void> {
  if (!PLANTS.includes(PLANT)) throw new Error(`CLOSE_PLANT=${PLANT}: "abort" or unset`);
  checkEnvironment();
  if (process.env.CLOSE_SWEEP === "1") sweep();
  // plantsBreaks: cleanup must not exit on a T4; judgeBreaks reads every break.
  const launch = launchArgs({ plantsBreaks: true });
  relay = watchDaemon(launch);
  plantLaunch(launch);
  const code = judgeBreaks(launch.state, await drive(launch));
  relay.stop();
  launch.cleanup({ keep: code !== 0 });
  endPlantedRun(code);
  if (code === 0 && !process.env.CLOSE_CHILD) {
    const failing = smallestFailing(PANES + 1);
    console.log(`close_and_cancel: passes today at PANES=${PANES}; ${failing === null ? `it also passes at every larger PANES up to ${MAX_PANES}` : `the smallest PANES at which it fails is ${failing}`}`);
  }
  process.exit(code);
}

void main();
