// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The sign-in card under load (sprint 671; connection-architecture refactor, stage 1; inventory rows C20, D20, D21, D22,
// D23, D24, E03). The sign-in card is the one place the window holds a long stream and sends a request per keystroke:
//   - picking a CLI driver in an unbound pane asks GET /api/cli/<cli>/status (run_controller.ts maybeOpenAuthPrompt, C20);
//     a not-signed-in answer appends an AuthPrompt row, which the pane draws once the picks bind it (no session is open yet:
//     the card holds no session stream, and openSession carries the row over when a message opens one);
//   - AuthPromptCard POSTs .../pty/start (D20), opens GET .../pty/stream/<sid> (E03, open until the CLI exits), POSTs
//     .../pty/stdin/<sid> for each keystroke (D23, not serialized: a fast typist has several in flight), GETs status again when the
//     stream's `exit` event arrives (D21), and POSTs .../pty/close/<sid> on cancel and on unmount (D24, D22).
// harness/shakeout/cli_login_signals.ts answers every one of these calls in the page, so the daemon is not in it, and
// tests/test_pty_routes_characterization.py pins the routes on an idle daemon. Neither loads the window's requests under the pool.
//
// What it drives, in one Electron window from source, against the real daemon: pane 1 (the boot pane) and pane 2 stay unbound with
// their driver rosters loaded (a new pane loads its roster when it is made, so a pane made once the pool is full cannot list a CLI
// at all); PANES (default 6) session panes, in panes 3 and up, stream turns as card 657 builds them (lib/window_load.ts
// STREAM_COMMAND), so the pool of six is full; then, in pane 1, a person picks the CLI driver, the card draws, and the person types
// twenty characters at 50 ms and Enter, and the scripted CLI exits; then in pane 2 a second card is started and cancelled.
//
// The CLI: a script named `codex` in a directory of the gate's own, put first on the daemon's PATH for this launch. It answers
// `codex login status` with "Not logged in" and runs tests/fixtures/fake_cli.py (card 653's scripted child, mode `echo`: it prints
// `Enter code: `, reads one line, prints it back, exits 0) for `codex login`. SUBSTRATE_CLI_ADAPTERS names `codex` alone, so the roster
// lists the stand-in and no other CLI on the machine, and SHELL is `/usr/bin/true`, so main's login-shell probe (electron/main.ts
// probeShellPath) restores no PATH that would put the machine's own `codex` first. No real CLI runs and no sign-in matters.
//
// What it measures, each request named: the status probe and the card's draw (from the click on the CLI's row); the pty start and
// the first stream frame; each of twenty keystrokes' echo (from the page's keydown to the byte drawn in the card) and the most stdin
// requests in flight at once; the exit, the second status, and (second card) the cancel's close.
//
// What it asserts (a miss names the requests still pending): the card is drawn within 5 s of the pick; the first frame within 5 s of
// the start; each typed byte echoes within 2 s; the exit shows within 2 s of Enter. Added by this gate, with the card's own 5 s: the
// second status and the cancel's close each answer within 5 s. The trace then holds, in the card's pane, CLI_STATUS_CHECKED authed
// false, CLI_LOGIN_PROMPTED and CLI_LOGIN_FINISHED (signed_in or failed for the first card, dismissed for the cancelled one).
//
// Both turn modes, as in cards 657, 664, 669 and 670: SIGNIN_TURNS=node (default) starts each streaming turn from this process, a
// request outside the window's pool; SIGNIN_TURNS=window sends it from the pane's input bar, so each running turn's POST holds a
// connection beside its stream. Exit 0 pass, 1 a bound missed with requests pending, 2 a failure with nothing pending. T4
// (electron/main/invariants) breaks for a pane that is behind and draws nothing for 1 s; every T4 is counted and reported, and any
// other INVARIANT_BROKEN fails the run (exit 2 when nothing else did), as card 670 does.
//
// PANES runs 1 to 6 (the window holds eight panes: PANES + the two card panes). When the gate passes it says so and runs itself at the
// larger PANES to name the smallest at which it fails; SIGNIN_SWEEP=1 runs it at 1 to 6 and names the smallest that fails.
// Drivers are lib/window_load.ts, shared with connection_budget.ts, four_windows_load.ts, write_rate.ts and fanout_and_polls.ts. Sprint 695: the
// status probe is the controller's request (the pane's host) and the card's start, stream, stdin and close are the window link's (cards 690
// and 691), so none reaches Chromium's network; the gate reads them at the client boundary (`Network.watchClient`) beside the page's network.
// SHAKEOUT_APP=<Substrate.app> runs the bundle. It joins gates:electron at milestone 1.
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Locator, type Page } from "playwright";
import { CliLoginFinishedOutcome, PaneDrawnConnection,
  Signal } from "../../web/vocabulary/signals.gen";
import { forEachJsonlLine, windowRecords } from "../library/trace_reading";
import { launchArgs, type Launch } from "../library/launch";
import { waitForApp } from "../library/window_reading";
import { scratchDir } from "../library/scratch_folders";
import {
  ATTACH_BOUND, READ_BOUND, Network, Steps, chromiumConnections, createSession, isTurnPost,
  paneState, pendingLine, plantHang, reportTracker, sendFromPane, sessionApi, smallWorkspace,
  splitLargest, startAttach, until, type HangPlant, type Session, type Tracked, type TurnStart,
} from "./lib/window_load";

const REPO_ROOT = join(__dirname, "..", "..");
const CLI = "codex";
const PANES = Number(process.env.PANES ?? 6);
const TURNS = (process.env.SIGNIN_TURNS ?? "node") as TurnStart;
const MAX_PANES = 8;
const FIRST_STREAM_PANE = 3;
const CARD_A = 1;
const CARD_B = 2;
const CARD_BOUND = 5_000;
const FRAME_BOUND = 5_000;
const ECHO_BOUND = 2_000;
const EXIT_BOUND = 2_000;
const ANSWER_BOUND = 5_000;
/** How long a step that missed its bound is still waited for, so the steps after it are measured when they can be. */
const LATE = 30_000;
const ECHO_GRACE = 10_000;
const KEYS = 20;
const KEY_MS = 50;
const TYPED = "abcdefghijklmnopqrst";
const PROMPT = "Enter code: ";
const MAX_LISTED = 20;

const net = new Network();
let plant: HangPlant | null = null;
const waitingLines = () => net.pendingNow().map((entry) => pendingLine(entry));
const steps = new Steps(undefined, waitingLines);

// ── the scripted CLI ──────────────────────────────────────────────────────────────────────────────

/** The directory holding the stand-in `codex`: card 653's scripted child behind a one-line wrapper, as the pty-route test builds it. */
function standIn(): string {
  const bin = scratchDir("signin-bin-");
  const python = spawnSync("/bin/sh", ["-c", "command -v python3"], { encoding: "utf8" }).stdout.trim();
  if (!python) throw new Error("no python3 on PATH for the scripted CLI");
  const script = join(REPO_ROOT, "tests", "fixtures", "fake_cli.py");
  if (!existsSync(script)) throw new Error(`the scripted child ${script} is missing`);
  writeFileSync(join(bin, CLI), [
    "#!/bin/sh",
    `if [ "$1" = login ] && [ "$2" = status ]; then echo "Not logged in"; exit 1; fi`,
    `if [ "$1" = login ]; then exec '${python}' '${script}' echo; fi`,
    `echo "signin_load stand-in: unsupported: $*" >&2`,
    "exit 2",
    "",
  ].join("\n"));
  chmodSync(join(bin, CLI), 0o755);
  return bin;
}

// ── what the page reports ─────────────────────────────────────────────────────────────────────────

interface CardRead { drawnAt: number | null; firstFrameAt: number | null; exitAt: number | null; echo: number[]; keys: { key: string; at: number }[] }

/** Installed before the pick: the first time the card is in the pane, its first frame, each typed byte's echo (the card's text holds
 *  the prompt and the typed prefix), the exit (the card's retry button), and every keydown with its time, all on the page's clock. */
const watchCard = (win: Page, pane: number) => win.evaluate(`(function () {
  var pane = ${pane}, typed = ${JSON.stringify(TYPED)}, prompt = ${JSON.stringify(PROMPT)};
  var all = window.__signin = window.__signin || {};
  var rec = all[pane] = { drawnAt: null, firstFrameAt: null, exitAt: null, echo: [], keys: [] };
  var card = null;
  var seen = function () {
    var root = document.querySelector('[data-pane="' + pane + '"]');
    if (!root) return;
    if (!card || !card.isConnected) {
      var span = Array.prototype.slice.call(root.querySelectorAll('span')).filter(function (s) { return s.textContent === 'login inside substrate'; })[0];
      card = (span && span.parentElement && span.parentElement.parentElement) || null;
      if (card) { card.setAttribute('data-signin-gate-card', String(pane)); if (rec.drawnAt === null) rec.drawnAt = Date.now(); }
    }
    if (!card) return;
    var text = card.textContent || '', now = Date.now();
    if (rec.firstFrameAt === null && text.indexOf(prompt) >= 0) rec.firstFrameAt = now;
    while (rec.echo.length < typed.length && text.indexOf(prompt + typed.slice(0, rec.echo.length + 1)) >= 0) rec.echo.push(now);
    if (rec.exitAt === null && Array.prototype.slice.call(card.querySelectorAll('button')).some(function (b) { return b.textContent === 'retry'; })) rec.exitAt = now;
  };
  new MutationObserver(seen).observe(document.body, { childList: true, subtree: true, characterData: true });
  document.addEventListener('keydown', function (ev) { rec.keys.push({ key: ev.key, at: Date.now() }); }, true);
  return true;
})()`);

const readCard = (win: Page, pane: number) => win.evaluate<CardRead | null>(`(window.__signin && window.__signin[${pane}]) || null`);

const rosterListsCli = (win: Page, pane: number) => win.evaluate<boolean>(`(function () {
  var c = window.__vm.get(${pane});
  if (!c) return false;
  return (c.snapshot().driverGroups || []).some(function (g) { return g.entries.indexOf(${JSON.stringify(CLI)}) >= 0; });
})()`);

// ── the pool ──────────────────────────────────────────────────────────────────────────────────────

let port = "";
const occupancyLog: string[] = [];
let peakOccupied = 0;

/** The pool of six, as the window sees it and as the operating system does. */
function occupancy(label: string): void {
  const open = net.streamsOpen(1).length;
  const waitingStreams = net.pendingNow(1).filter((entry) => entry.type === "eventsource").length;
  const held = net.heldTurns(1).length;
  const other = net.pendingNow(1).filter((entry) => entry.type !== "eventsource" && !isTurnPost(entry)).length;
  const connections = chromiumConnections(port);
  peakOccupied = Math.max(peakOccupied, connections);
  const line = `${label}: ${open} streams open, ${waitingStreams} waiting for a connection, ${held} turn POST(s) held, ${other} other request(s) pending; Chromium holds ${connections} connection(s) to the daemon (the pool is six)`;
  occupancyLog.push(line);
  console.log(`signin_load: pool — ${line}`);
}

/** The most requests of one list held open at once, each from its send to its answer (or to now). */
function mostAtOnce(entries: Tracked[]): number {
  const now = Date.now();
  const edges = entries.flatMap((entry) => [[entry.t0, 1], [entry.tResponse ?? entry.tEnd ?? now, -1]] as [number, number][]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let open = 0;
  let peak = 0;
  for (const [, delta] of edges) { open += delta; peak = Math.max(peak, open); }
  return peak;
}

// ── the requests the card makes ───────────────────────────────────────────────────────────────────

const ROUTES = {
  status: new RegExp(`^/api/cli/${CLI}/status$`),
  start: new RegExp(`^/api/cli/${CLI}/pty/start$`),
  stream: new RegExp(`^/api/cli/${CLI}/pty/stream/[^/]+$`),
  stdin: new RegExp(`^/api/cli/${CLI}/pty/stdin/[^/]+$`),
  close: new RegExp(`^/api/cli/${CLI}/pty/close/[^/]+$`),
};

/** The window's requests to `route` sent at or after `since`, oldest first. */
const sent = (route: keyof typeof ROUTES, method: string, since: number): Tracked[] =>
  net.tracked.filter((entry) => entry.win === 1 && entry.t0 >= since && entry.method === method && ROUTES[route].test(entry.path.split("?")[0])).sort((a, b) => a.t0 - b.t0);

const answeredIn = (entry: Tracked | undefined): number | null => (entry && entry.tResponse !== null ? entry.tResponse - entry.t0 : null);

const verdictOf = (name: string, bound: number, ms: number | null, what: string) => {
  const ok = ms !== null && ms <= bound;
  steps.verdicts.push({ name, bound, ms: ms ?? bound, ok, why: ms === null ? `${what} never happened` : `${what} took ${ms} ms`, streams: "", ...(ok ? {} : { pending: waitingLines() }) });
};

// ── the set-up ────────────────────────────────────────────────────────────────────────────────────

interface Rig { win: Page; api: Session; sessions: string[] }

/** The session panes, in panes FIRST_STREAM_PANE and up, one stream each, then every session's turn running. lib/window_load.ts
 *  startStreams numbers its panes from 1, and here panes 1 and 2 are the card panes, made before the pool fills. */
async function streamPanes(win: Page, api: Session, sessions: string[]): Promise<void> {
  for (let index = 0; index < sessions.length; index++) {
    const pane = FIRST_STREAM_PANE + index;
    await splitLargest(win, pane);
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

async function setUp(app: ElectronApplication): Promise<Rig> {
  const win = await app.firstWindow({ timeout: 30_000 });
  // Before the page's own scripts run where they can: its first requests (the boot loaders) are the controller's, in the window host.
  await net.watchClient(win, 1);
  await waitForApp(win);
  win.setDefaultTimeout(10_000);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setContentSize(1512, 945); });
  const origin = new URL(win.url()).origin;
  port = new URL(origin).port;
  net.watch(win, origin, 1);
  const api = sessionApi(origin);
  await until(`pane ${CARD_A}'s roster lists ${CLI}`, ATTACH_BOUND, () => rosterListsCli(win, CARD_A), (listed) => listed);
  await splitLargest(win, CARD_B);
  await until(`pane ${CARD_B}'s roster lists ${CLI}`, ATTACH_BOUND, () => rosterListsCli(win, CARD_B), (listed) => listed);
  await watchCard(win, CARD_A);
  await watchCard(win, CARD_B);
  const sessions = await Promise.all(Array.from({ length: PANES }, (_, index) => createSession(api, `signin-${index + 1}`, smallWorkspace(`signin${index + 1}`), true)));
  await streamPanes(win, api, sessions);
  return { win, api, sessions };
}

// ── what a person does in a card pane ─────────────────────────────────────────────────────────────

/** The element's own click handler, dispatched in the page: with eight panes a resize gutter can lie over a row or a button in a narrow
 *  pane, and Playwright's click refuses a point another element intercepts (card 670 clicks its task link the same way). */
const domClick = (target: Locator) => target.evaluate((element) => { (element as HTMLElement).click(); });

/** In an unbound pane: the sandbox row, the CLI's row, then guidance, length and tone (the picks bind the pane, as
 *  cli_login_signals.ts does; no session opens until a message is sent). Resolves with the time of the click on the CLI's row, the pick that asks for the status. */
async function pickCli(win: Page, pane: number): Promise<number> {
  const inPane = (selector: string) => win.locator(`[data-pane="${pane}"] ${selector}`);
  // A miss names the action it was on, not only Playwright's timeout.
  const act = async (what: string, action: () => Promise<unknown>) => { try { await action(); } catch (err) { throw new Error(`${what}: ${(err as Error).message.split("\n")[0]}`); } };
  await act("the path input click", () => inPane(`[data-ws-input="${pane}"]`).click());
  await win.keyboard.press("Enter");
  await act("the model half arming", () => inPane('[data-model-half][data-armed="1"]').first().waitFor({ state: "visible" }));
  const row = inPane(`[data-model-row="${CLI}"] > span`).first();
  if (!(await row.isVisible())) await act("the cli agents header click", () => domClick(inPane('[data-model-row="cli agents"] > span').first()));
  await act(`the ${CLI} row showing`, () => row.waitFor({ state: "visible" }));
  const pickAt = Date.now();
  await act(`the ${CLI} row click`, () => domClick(row));
  await act("the guidance row click", () => domClick(inPane('[data-guidance-row="auto"]').first()));
  await act("the length row click", () => domClick(inPane('[data-length-row="normal"]').first()));
  await act("the tone row click", () => domClick(inPane('[data-tone-row="neutral"]').first()));
  return pickAt;
}

interface Opened { pickAt: number; startAt: number | null; drawn: number | null; frame: number | null }

/** One request as the log tells it: "never sent", "never answered", or its answer time and its lag from `from`. */
function told(entry: Tracked | undefined, from?: number): string {
  if (!entry) return "never sent";
  if (entry.tResponse === null) return "never answered";
  return `answered ${entry.tResponse - entry.t0} ms after it was sent${from === undefined ? "" : ` (+${entry.t0 - from} ms from the trigger)`}`;
}

/** The card as last read, waited for up to `bound` until `set` holds of it. */
const waitCard = (win: Page, pane: number, what: string, bound: number, set: (card: CardRead) => boolean) =>
  until(what, bound, () => readCard(win, pane), (card) => card !== null && set(card)).catch(() => readCard(win, pane));

const missedStep = (name: string, bound: number, why: string) =>
  steps.verdicts.push({ name, bound, ms: bound, ok: false, why, streams: "", pending: waitingLines() });

/** The card's first frame, timed from the pty start's send; the start and the stream are named either way. */
async function firstFrame(win: Page, pane: number, label: string, pickAt: number): Promise<number | null> {
  const start = sent("start", "POST", pickAt)[0];
  const name = `${label}: the first frame arrives within 5 s of the start`;
  let frame: number | null = null;
  if (start) {
    const after = await waitCard(win, pane, `${label}: the first frame`, LATE, (card) => card.firstFrameAt !== null);
    frame = after?.firstFrameAt != null ? after.firstFrameAt - start.t0 : null;
  }
  const stream = sent("stream", "GET", pickAt)[0];
  console.log(`signin_load: ${label}: pty start ${told(start)}; stream ${stream ? (stream.tResponse === null ? "never opened" : `opened ${stream.tResponse - stream.t0} ms after it was sent`) : "never requested"}; first frame ${frame === null ? "never arrived" : `${frame} ms after the start was sent`}`);
  if (start) verdictOf(name, FRAME_BOUND, frame, "the first frame");
  else missedStep(name, FRAME_BOUND, "the pty start was never sent");
  return frame;
}

/** Picks the CLI in `pane`, then times the card's draw and first frame; both are waited for up to LATE so later steps can be measured. */
async function openCard(win: Page, pane: number, label: string): Promise<Opened | null> {
  let pickAt = 0;
  occupancy(`${label}: before the pick`);
  if (!await steps.step(`${label}: pick ${CLI} in pane ${pane}`, ATTACH_BOUND, async () => { pickAt = await pickCli(win, pane); })) return null;
  const read = await waitCard(win, pane, `${label}: the card drawn`, LATE, (card) => card.drawnAt !== null);
  const drawn = read?.drawnAt != null ? read.drawnAt - pickAt : null;
  console.log(`signin_load: ${label}: status probe ${told(sent("status", "GET", pickAt)[0], pickAt)}; the card ${drawn === null ? "never drew" : `drew ${drawn} ms after the pick`}`);
  verdictOf(`${label}: the card is drawn within 5 s of the pick`, CARD_BOUND, drawn, "the card's draw");
  occupancy(`${label}: the card drawn or past its bound`);
  const frame = await firstFrame(win, pane, label, pickAt);
  return { pickAt, startAt: sent("start", "POST", pickAt)[0]?.t0 ?? null, drawn, frame };
}

/** The verdicts a card with no first frame leaves unmeasured, each a miss. */
function skipTyping(label: string): void {
  missedStep(`${label}: each typed byte echoes within 2 s`, ECHO_BOUND, "the card had no first frame to type at");
  missedStep(`${label}: the exit shows within 2 s of Enter`, EXIT_BOUND, "the card had no first frame to type at");
  missedStep(`${label}: the second status answers within 5 s`, ANSWER_BOUND, "the card had no first frame to type at");
}

/** Twenty keystrokes at 50 ms; each echo timed from its keydown, the stdin requests counted, the card photographed. */
async function typeKeys(win: Page, pane: number, shots: string, label: string): Promise<void> {
  await win.locator(`[data-signin-gate-card="${pane}"]`).evaluate((card) => { (card as HTMLElement).focus(); });
  const typeAt = Date.now();
  await win.keyboard.type(TYPED, { delay: KEY_MS });
  const typedAt = Date.now();
  const settle = await waitCard(win, pane, `${label}: the echoes`, ECHO_BOUND + ECHO_GRACE, (card) => card.echo.length >= KEYS);
  occupancy(`${label}: ${KEYS} keystrokes typed, ${settle?.echo.length ?? 0} echoed`);
  await win.locator(`[data-signin-gate-card="${pane}"]`).screenshot({ path: join(shots, `card-${pane}.png`) }).catch(() => undefined);
  const keys = (settle?.keys ?? []).filter((key) => key.at >= typeAt && key.key.length === 1).slice(0, KEYS);
  const delays = keys.map((key, index) => (settle?.echo[index] !== undefined ? settle.echo[index] - key.at : null));
  const stdin = sent("stdin", "POST", typeAt);
  console.log(`signin_load: ${label}: typed ${keys.length} of ${KEYS} keystrokes over ${typedAt - typeAt} ms; ${stdin.length} stdin request(s) sent, ${stdin.filter((entry) => entry.tResponse !== null).length} answered, the most in flight at once ${mostAtOnce(stdin)}, slowest answer ${stdin.reduce((worst, entry) => Math.max(worst, (entry.tResponse ?? Date.now()) - entry.t0), 0)} ms`);
  console.log(`signin_load: ${label}: echo delay per keystroke (ms from keydown): ${delays.map((delay, index) => `${TYPED[index]}=${delay ?? "never"}`).join(" ")}`);
  const missing = delays.length < KEYS || delays.some((delay) => delay === null);
  verdictOf(`${label}: each typed byte echoes within 2 s`, ECHO_BOUND, missing ? null : Math.max(...delays.map((delay) => delay ?? 0)), `the slowest echo (${keys.length} of ${KEYS} keystrokes typed)`);
}

/** Enter ends the line: the child prints it back and exits; the exit and the second status are timed. */
async function pressEnter(win: Page, pane: number, label: string): Promise<void> {
  const enterAt = Date.now();
  await win.keyboard.press("Enter");
  const exited = await waitCard(win, pane, `${label}: the exit`, EXIT_BOUND + LATE, (card) => card.exitAt !== null);
  const enterKey = (exited?.keys ?? []).filter((key) => key.key === "Enter" && key.at >= enterAt - 50).pop();
  const exitMs = exited?.exitAt != null ? exited.exitAt - (enterKey?.at ?? enterAt) : null;
  verdictOf(`${label}: the exit shows within 2 s of Enter`, EXIT_BOUND, exitMs, "the exit");
  // The exit shows when the card draws its retry button; the card asks for the status as the stream's `exit` event arrives, so the request
  // can be sent or answered a few ms after the card shows it. The answer is waited for, up to the bound, before it is read.
  const secondStatus = () => Promise.resolve(sent("status", "GET", enterAt)[0]);
  const second = await until(`${label}: the second status answered`, ANSWER_BOUND, secondStatus, (entry) => entry?.tResponse != null).catch(secondStatus);
  console.log(`signin_load: ${label}: the exit ${exitMs === null ? "never showed" : `showed ${exitMs} ms after Enter`}; second status ${told(second, enterAt)}`);
  verdictOf(`${label}: the second status answers within 5 s`, ANSWER_BOUND, answeredIn(second), "the second status");
  occupancy(`${label}: after the exit`);
}

async function typeAndExit(win: Page, pane: number, shots: string, opened: Opened): Promise<void> {
  const label = `card ${pane}`;
  if (opened.frame === null) { skipTyping(label); return; }
  await typeKeys(win, pane, shots, label);
  await pressEnter(win, pane, label);
}

/** The cancel button, and the close it sends. */
async function cancelCard(win: Page, pane: number, opened: Opened): Promise<void> {
  const label = `card ${pane}`;
  const name = `${label}: the cancel's close answers within 5 s`;
  if (opened.drawn === null) { missedStep(name, ANSWER_BOUND, "the card was never drawn, so it had no cancel"); return; }
  const cancelAt = Date.now();
  await domClick(win.locator(`[data-signin-gate-card="${pane}"] button`).filter({ hasText: "cancel" }).first());
  const closed = () => Promise.resolve(sent("close", "POST", cancelAt)[0]);
  const close = await until(`${label}: the close`, ANSWER_BOUND + LATE, closed, (entry) => entry?.tResponse != null).catch(closed);
  console.log(`signin_load: ${label}: cancel's close ${told(close, cancelAt)}`);
  verdictOf(name, ANSWER_BOUND, answeredIn(close), "the cancel's close");
  occupancy(`${label}: after the cancel`);
}

// ── the run ───────────────────────────────────────────────────────────────────────────────────────

async function run(app: ElectronApplication, shots: string): Promise<string[]> {
  const { win } = await setUp(app);
  occupancy("the streams open");
  await win.screenshot({ path: join(shots, "panes.png") }).catch(() => undefined);
  const first = await openCard(win, CARD_A, "card 1");
  if (first) await typeAndExit(win, CARD_A, shots, first);
  const second = await openCard(win, CARD_B, "card 2");
  if (second) await cancelCard(win, CARD_B, second);
  await win.screenshot({ path: join(shots, "end.png") }).catch(() => undefined);
  console.log("signin_load: the pool's occupancy at each step:");
  for (const line of occupancyLog) console.log(`  ${line}`);
  await reportTracker("signin_load", net, steps, [1], plant); // before the quit, while the requests can still answer (sprint 707)
  return net.pendingNow().filter((entry) => !isTurnPost(entry) && entry.type !== "eventsource").map((entry) => pendingLine(entry));
}

// ── the trace, the verdicts, the exit code ────────────────────────────────────────────────────────

/** What the window wrote, read after the app has closed. */
function printTrace(launch: Launch): void {
  const records = windowRecords(launch);
  const named = (name: Signal) => records.filter((record) => record.name === String(name) && record.payload.driver === CLI);
  console.log(`signin_load: trace — CLI_STATUS_CHECKED ${named(Signal.CLI_STATUS_CHECKED).length}, CLI_LOGIN_PROMPTED ${named(Signal.CLI_LOGIN_PROMPTED).length}, CLI_LOGIN_FINISHED ${named(Signal.CLI_LOGIN_FINISHED).map((record) => `${String(record.payload.outcome)} pane ${String(record.pane_id)}`).join(", ") || "0"}; STREAM_ATTACHED ${records.filter((record) => record.name === String(Signal.STREAM_ATTACHED)).length}`);
  const check = (name: string, seen: number, want: number) => steps.verdicts.push({ name: `the trace holds ${name}`, bound: want, ms: seen, ok: seen === want, why: `${seen} written, ${want} expected`, streams: "" });
  for (const pane of [CARD_A, CARD_B]) {
    const mine = (name: Signal) => named(name).filter((record) => record.pane_id === pane);
    check(`CLI_STATUS_CHECKED authed false in pane ${pane}`, mine(Signal.CLI_STATUS_CHECKED).filter((record) => record.payload.authed === false).length, 1);
    check(`CLI_LOGIN_PROMPTED in pane ${pane}`, mine(Signal.CLI_LOGIN_PROMPTED).length, 1);
    const finished = mine(Signal.CLI_LOGIN_FINISHED).map((record) => String(record.payload.outcome));
    const allowed: string[] = pane === CARD_A ? [CliLoginFinishedOutcome.SIGNED_IN, CliLoginFinishedOutcome.FAILED] : [CliLoginFinishedOutcome.DISMISSED];
    check(`CLI_LOGIN_FINISHED ${allowed.join(" or ")} once in pane ${pane}`, finished.filter((outcome) => allowed.includes(outcome)).length, 1);
  }
}

function printVerdicts(): void {
  console.log("signin_load: step | bound ms | took ms | verdict");
  for (const verdict of steps.verdicts) console.log(`  ${verdict.name} | ${verdict.bound} | ${verdict.ms} | ${verdict.ok ? "ok" : `MISSED: ${verdict.why}`}`);
}

function countByRoute(lines: string[]): string {
  const by = new Map<string, number>();
  for (const line of lines) {
    const route = line.replace(/^HELD /, "").split(" (")[0].replace(/\/(session|records)\/[^/?]+/, "/$1/<id>").replace(/\/(stream|stdin|close)\/[^/?]+/, "/$1/<sid>");
    by.set(route, (by.get(route) ?? 0) + 1);
  }
  return Array.from(by).sort((a, b) => b[1] - a[1]).map(([route, n]) => `${n} x ${route}`).join(", ");
}

function poolSum(): string {
  const held = TURNS === "window" ? `, and the window's turns hold ${PANES} POSTs` : "";
  return `${PANES} streaming pane(s) hold ${PANES} streams${held}; each card adds its status probe, its pty start and its pty stream, and a keystroke its stdin POST, against the pool of six (Chromium held at most ${peakOccupied})`;
}

function printFailure(pending: string[], missed: Steps["verdicts"], waiting: boolean): void {
  console.error(`signin_load: FAIL (${waiting ? "requests pending" : "nothing pending"}) — ${missed.length} step(s) missed with ${PANES} streaming pane(s), turns from the ${TURNS}; ${poolSum()}; ${pending.length} request(s) still pending`);
  console.error(`  pending at the end by route: ${countByRoute(pending)}`);
  for (const line of pending.slice(0, MAX_LISTED)) console.error(`  pending: ${line}`);
  if (pending.length > MAX_LISTED) console.error(`  ... and ${pending.length - MAX_LISTED} more pending`);
  for (const entry of missed) console.error(`  missed: ${entry.name} (bound ${entry.bound} ms): ${entry.why}${entry.pending?.length ? `; ${entry.pending.length} waiting then (${countByRoute(entry.pending)})` : ""}`);
}

/** The exit code: 0 pass, 1 a bound missed with requests pending, 2 a failure with nothing pending. */
function finish(pending: string[]): number {
  const missed = steps.verdicts.filter((entry) => !entry.ok);
  if (missed.length === 0) {
    console.log(`signin_load: ok — passes with ${PANES} streaming pane(s), turns from the ${TURNS}: both cards drew within ${CARD_BOUND} ms, their first frames within ${FRAME_BOUND} ms, every keystroke echoed within ${ECHO_BOUND} ms, the exit showed within ${EXIT_BOUND} ms, the second status and the cancel answered within ${ANSWER_BOUND} ms; ${poolSum()}.`);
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
  console.log(`signin_load: INVARIANT_BROKEN in main.jsonl: ${t4.length} T4${t4.length ? ` (panes ${t4.map((entry) => String(entry.pane)).join(", ")})` : ""}; ${other.length} other${other.length ? `: ${other.map((entry) => `${entry.rule} pane ${String(entry.pane)}`).join(", ")}` : ""}`);
  return other.length > 0 && code === 0 ? 2 : code;
}

// ── running itself at other pane counts ───────────────────────────────────────────────────────────

/** Runs this gate at `panes` in a child process, as the same turn mode; the exit code and the line that says why. */
function runAt(panes: number): { code: number; tail: string } {
  const child = spawnSync("npx", ["tsx", __filename], { env: { ...process.env, PANES: String(panes), SIGNIN_CHILD: "1", SIGNIN_SWEEP: "" }, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, timeout: 15 * 60_000 });
  const lines = `${child.stdout}${child.stderr}`.split("\n").filter((line) => /signin_load: (ok|FAIL)/.test(line));
  return { code: child.status ?? 2, tail: lines[lines.length - 1] ?? "no verdict line" };
}

/** The smallest PANES from `from` to the most the window holds at which the gate does not pass, or null. */
function smallestFailing(from: number): number | null {
  for (let panes = from; panes <= MAX_PANES - 2; panes++) {
    const result = runAt(panes);
    console.log(`signin_load: sweep — PANES=${panes}: exit ${result.code}; ${result.tail}`);
    if (result.code !== 0) return panes;
  }
  return null;
}

/** The launch with the stand-in CLI first on the daemon's PATH, no login shell to undo it, and the roster limited to it. */
function standInLaunch(): Launch {
  const bin = standIn();
  // plantsBreaks: cleanup must not exit on a T4; judgeBreaks reads every break.
  const launch = launchArgs({ plantsBreaks: true });
  launch.options.env.PATH = `${bin}:${process.env.PATH ?? ""}`;
  launch.options.env.SHELL = "/usr/bin/true";
  launch.options.env.SUBSTRATE_CLI_ADAPTERS = CLI;
  return launch;
}

/** Drives the app to its end and closes it; the requests still pending, and the exit code of the verdicts. */
async function drive(launch: Launch, shots: string): Promise<number> {
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let pending: string[] = [];
  try {
    pending = await run(app, shots);
  } catch (err) {
    console.error(`signin_load: FAIL (no verdict) — ${(err as Error).message}`);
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
    console.error(`signin_load: FAIL (no verdict) — ${(err as Error).message}`);
    printVerdicts();
    return 2;
  }
}

function checkEnvironment(): void {
  if (TURNS !== "node" && TURNS !== "window") throw new Error(`SIGNIN_TURNS=${String(process.env.SIGNIN_TURNS)}: "node" or "window"`);
  if (!Number.isInteger(PANES) || PANES < 1 || PANES > MAX_PANES - 2) throw new Error(`PANES=${String(process.env.PANES)}: 1 to ${MAX_PANES - 2} (the window holds ${MAX_PANES} panes, and two are the cards')`);
}

async function main(): Promise<void> {
  checkEnvironment();
  if (process.env.SIGNIN_SWEEP === "1") {
    const failing = smallestFailing(1);
    console.log(`signin_load: sweep — ${failing === null ? `the gate passes at every PANES from 1 to ${MAX_PANES - 2}` : `the smallest PANES at which the gate does not pass is ${failing}`} (turns from the ${TURNS})`);
    process.exit(failing === null ? 0 : 1);
  }
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const shots = join(__dirname, "..", "..", "runs", "packaged", `sprint-671-${stamp}-${PANES}-panes-${TURNS}`);
  mkdirSync(shots, { recursive: true });
  const launch = standInLaunch();
  plant = plantHang(launch);
  const code = judgeBreaks(launch.state, await drive(launch, shots));
  plant?.stop();
  launch.cleanup({ keep: code !== 0 });
  if (code === 0 && !process.env.SIGNIN_CHILD) {
    const failing = smallestFailing(PANES + 1);
    console.log(`signin_load: passes today at PANES=${PANES}; ${failing === null ? `it also passes at every larger PANES up to ${MAX_PANES - 2}, the most the window holds, so no PANES fails` : `the smallest PANES at which it fails is ${failing}`}`);
  }
  process.exit(code);
}

void main();
