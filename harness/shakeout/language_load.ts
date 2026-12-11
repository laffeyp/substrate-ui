// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The language-load gate (sprint 663 and its round 2; connection-architecture refactor, stage 1). The window asks
// `GET /api/session/<id>/language` on every attach and after every `Returned` (run_controller.ts refreshLanguage);
// on a large record the daemon re-profiles every text, composed prompts first (TARGET-2026-12-02-connection-architecture-
// language-stage.md, the cost table: 128.5 s on a 370 MB record). Each such request holds one of Chromium's six
// connections to the daemon for its whole duration, which is how the 2026-11-29 freeze came about. Sprints 550-552 added a
// per-session switch that answers the empty view at once and leaves the cost with the switch on; sprint 648 made concurrent
// requests for one record size share one computation. Neither shortens the computation. This gate puts that cost in the
// running Electron app, from source, under the load that caused the freeze, and is the test stage 7 (the window host folds
// the language view, and the window sends no `/language` after frames) must turn green.
//
// The record. Nothing is read from ~/.substrate*. The gate generates it through the app's own daemon: a session on the
// deterministic driver takes turns whose messages are long prose, so the kernel itself writes UserMessage, PromptComposed
// (the composed prompt carries the message again, and the system text), ModelReply, LanguageProfile and Returned frames, and
// the session stays resumable. Sizing: the gate first measures the route's cost per sent character on a small session
// (LANGUAGE_CAL_TURNS turns of LANGUAGE_CAL_CHARS characters, one /language answer timed), then sends enough characters
// that the answer should take LANGUAGE_TARGET_S seconds (15, 1.5 times the 10 s floor the card names). The large record's
// own first answer is then timed from outside the window; under 10 s the record is too small for this machine and the gate
// stops with exit 2 and the numbers.
//
// The route, from this process (outside the window's pool), on the large record:
//   switch on:  the first answer takes at least 10 s (the cost); a second request for the same record size is answered from
//               the cache; two requests sent together after the record grows share one computation (sprint 648).
//   switch off: the route answers the empty view in under 100 ms, twice, without reading the record.
//
// The load, in the Electron window (the same for both switches). Three session panes: pane 1 is the large session, panes 2 and
// 3 stream (a bash turn that prints a line every 0.2 s for five minutes, as sprint 657's gate does). Three streams and the
// editor's two watch streams hold five of Chromium's six connections to the daemon (sprint 657: three panes and an editor
// settle every step in under 400 ms), so one connection is left for everything else the window asks. Pane 1 attaches first, so
// its /language starts while the rest goes on. Then, with that first request computing: panes 2 and 3 attach and take their
// turns; a message sent in pane 1 whose turn ends at once (the record grows, `Returned` fires `refreshLanguage` again,
// round 2 item 1); `/language open` and the Language lens chip (item 2); then the editor in pane 2, on its own workspace,
// with what a person does there (lib/window_load.ts `exercise`: tree, open, type and save, a 100,000-line file, slice reads,
// the file watch, search). Each step has the bound sprint 657 gives it (5 s for a read, 2 s for a watch change, 10 s for an
// attach).
//
// How the requests are read (sprint 701; before it the gate read Chromium's network, which has carried no /language request since
// cards 681 to 691 moved every request into the window host). Two observers, both from lib/window_load.ts. The tracker
// (`Network.watchClient`, sprint 695) reads each request where the page hands it over, the pane client's `fetchJson`, and the page's
// network beside it; a /language request is a `Tracked` with its send time, its answer and its end, and one queued in the host behind
// others is held from the call, as the page sees it. The daemon relay (`watchDaemon`, sprint 697) sits in front of the daemon's socket
// and sees each request as the daemon does: the first byte of the answer, whether it was whole, and when the host cut the socket. The
// switch-off bound (100 ms) is checked on both.
//
// Verdict. A step that misses its bound is a miss. Exit 1 when some step missed, a /language request of the large pane was
// outstanding for at least 10 s, and at least one other request (an editor read, a pane attach) waited behind it for a second
// or more; the output names the language request's age, how many it held at once, and each request that waited. Exit 2 when a
// step missed and the language request is not the explanation, or the run itself failed. Exit 0 when every step held. With the
// switch off (LANGUAGE_LOAD_SWITCH=off), every /language request of the large pane must also settle within 100 ms (the route
// reads no record) and the lens must draw its off state. With the switch on, the gate ends by turning the switch off from the
// lens header, as a person does, and checks the route and the lens again.
//
// Today (sprint 703's run): LANGUAGE_LOAD_SWITCH=off and =on both exit 0. With the switch on the gate prints the /language requests the large pane held
// and nothing waits behind them, because a held request has its own agent in the window host (sprint 675). The lens header follows the switch
// (sprint 703: `LanguageLens.tsx` reads `languageEnabled` through `useLanguageEnabled`, so a flip redraws the header with no envelope); before
// sprint 703 the header stayed "language on" after the switch flipped and that step was the one it missed (exit 2). It is not in gates:electron
// now; at stage 7 it joins, with the window sending no `/language` after frames. SHAKEOUT_APP=<Substrate.app> runs the bundle.
import { mkdirSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { PaneDrawnConnection } from "../../web/vocabulary/signals.gen";
import { GraphMode } from "../../web/app/state/meta";
import { launchArgs, type Launch } from "../library/launch";
import { waitForApp } from "../library/window_reading";
import {
  ATTACH_BOUND, QUIT_BOUND, READ_BOUND, Network, Steps, createSession, editorWorkspace, exercise, focusPane, isTurnPost, paneState,
  quit, reportTracker, sendFromPane, sessionApi, sleep, smallWorkspace, splitLargest, startAttach, until, watchDaemon,
  type Ctx, type DaemonWatch, type Session, type Tracked,
} from "./lib/window_load";

const SWITCH = process.env.LANGUAGE_LOAD_SWITCH ?? "on";

/** The floor the card sets: the first /language answer takes at least this long. */
const FLOOR_MS = 10_000;
/** What the record is sized for: 1.5 times the floor, so a machine a third faster than the calibration still clears it. */
const TARGET_S = 15;
const CAL_TURNS = 4;
const CAL_CHARS = 250_000;
/** One message's length: under the daemon's 4 MiB body cap (daemon/exchange.py _MAX_BODY_BYTES) with room. */
const TURN_CHARS = 1_000_000;
/** The route answers the empty view in under this (off), and a cached answer in under CACHED_MS. */
const EMPTY_MS = 100;
const CACHED_MS = 1_000;
/** A request that took this long to answer while a language request was outstanding "waited behind it" (sprint 657: every
 *  step settles in under 400 ms with a free connection). */
const WAITED_MS = 1_000;
/** Two requests sent together share one computation when both are back in under this multiple of one answer's time. */
const SHARED_FACTOR = 1.5;

const STREAM_BOUND = 10_000;

const net = new Network();
/** The daemon's side of every request the window host makes (set in main, before the app starts). */
let relay: DaemonWatch | null = null;
const steps = new Steps(() => `${net.streamsOpen(1).length} streams open`, () => net.pendingNow().map((entry) => `${entry.method} ${entry.path} (${entry.type}), pending ${Date.now() - entry.t0} ms`));
const verdicts = steps.verdicts;

// ── the record ─────────────────────────────────────────────────────────────────────────────────────

const WORDS = ("the of and to in is that for it as was with be by on not he this are or his from at which but have an had they you were their one "
  + "all we can her has there been if more when will would who so no session record frame turn reply measure window stream pane").split(" ");

/** `chars` characters of seeded prose: sentences of 6 to 18 words from a fixed list plus 500 coined terms, so the text profiles as
 *  prose and no two turns repeat. */
function prose(chars: number, seed: number): string {
  let state = (Math.imul(seed + 1, 2654435761) >>> 0) || 1;
  const next = () => { state ^= state << 13; state >>>= 0; state ^= state >>> 17; state ^= state << 5; state >>>= 0; return state; };
  const out: string[] = [];
  let total = 0;
  while (total < chars) {
    const count = 6 + (next() % 13);
    const sentence: string[] = [];
    for (let index = 0; index < count; index++) {
      const pick = next() % (WORDS.length + 500);
      sentence.push(pick < WORDS.length ? WORDS[pick] : `term${pick - WORDS.length}`);
    }
    const text = `${sentence.join(" ")}. `;
    out.push(text);
    total += text.length;
  }
  return out.join("").slice(0, chars);
}

const dirBytes = (dir: string): number => readdirSync(dir, { withFileTypes: true })
  .reduce((sum, entry) => sum + (entry.isDirectory() ? dirBytes(join(dir, entry.name)) : statSync(join(dir, entry.name)).size), 0);

interface Reply { status: number; ms: number; body: string }

/** One request from this process, outside the window's pool; the time is to the whole body. */
async function call(origin: string, method: string, path: string, body?: unknown): Promise<Reply> {
  const started = Date.now();
  const response = await fetch(origin + path, {
    method, headers: { Origin: origin, "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  return { status: response.status, ms: Date.now() - started, body: text };
}

interface View { lines: unknown[]; last_seq: number }
const parseView = (reply: Reply): View => JSON.parse(reply.body) as View;
const languagePath = (session: string) => `/api/session/${encodeURIComponent(session)}/language`;

async function takeTurns(api: Session, session: string, turns: number, chars: number, seedBase: number): Promise<number> {
  const started = Date.now();
  for (let turn = 0; turn < turns; turn++) await api.post(`/api/session/${session}/turn`, { text: `turn ${turn}: ${prose(chars, seedBase + turn)}` });
  return Date.now() - started;
}

const recordBytes = (launch: Launch, session: string) => dirBytes(join(launch.state, "sessions", session, "record"));

interface Sizing { usPerChar: number; turns: number; chars: number }

/** The route's cost per character a turn's message carries, measured on a small session: the message is profiled as a
 *  UserMessage and again inside the composed prompt, so a sent character is paid for twice. */
async function calibrate(api: Session, origin: string, launch: Launch): Promise<Sizing> {
  const session = await createSession(api, "language-load-cal", smallWorkspace("lang-cal"), false);
  const generated = await takeTurns(api, session, CAL_TURNS, CAL_CHARS, 1_000);
  const sent = CAL_TURNS * CAL_CHARS;
  const answer = await call(origin, "GET", languagePath(session));
  if (answer.status !== 200) throw new Error(`calibration: GET /language answered ${answer.status} ${answer.body.slice(0, 120)}`);
  const usPerChar = (answer.ms * 1000) / sent;
  const chars = Math.ceil((TARGET_S * 1_000_000) / usPerChar);
  const turns = Math.max(CAL_TURNS, Math.ceil(chars / TURN_CHARS));
  console.log(`language_load: calibration — ${CAL_TURNS} turns, ${sent} characters sent (${generated} ms to write), record ${recordBytes(launch, session)} bytes; GET /language took ${answer.ms} ms (${parseView(answer).lines.length} lines): ${usPerChar.toFixed(3)} us per sent character`);
  console.log(`language_load: sizing — ${TARGET_S} s wanted: ${chars} characters, so ${turns} turns of ${TURN_CHARS} (${turns * TURN_CHARS} sent; at least ${CAL_TURNS} turns)`);
  return { usPerChar, turns, chars };
}

/** The large session: the sized turns, with the switch on (a session measures by default). */
async function generate(api: Session, launch: Launch, sizing: Sizing): Promise<string> {
  const session = await createSession(api, "language-load-large", smallWorkspace("lang-large"), false);
  const ms = await takeTurns(api, session, sizing.turns, TURN_CHARS, 50_000);
  console.log(`language_load: the large session ${session}: ${sizing.turns} turns of ${TURN_CHARS} characters written in ${ms} ms; record ${recordBytes(launch, session)} bytes`);
  return session;
}

/** A turn short enough to end at once: the record grows by a few frames, so its size, the cache's key, changes. */
async function grow(api: Session, session: string, launch: Launch): Promise<number> {
  await api.post(`/api/session/${session}/turn`, { text: "ok" });
  return recordBytes(launch, session);
}

// ── the route, from outside the window ─────────────────────────────────────────────────────────────

async function routeSwitchOn(api: Session, origin: string, launch: Launch, session: string): Promise<void> {
  let firstMs = 0;
  await steps.step("switch on: the first /language answer takes at least 10 s", 600_000, async () => {
    const answer = await call(origin, "GET", languagePath(session));
    firstMs = answer.ms;
    console.log(`language_load: route, switch on — first answer ${answer.ms} ms, ${parseView(answer).lines.length} lines, ${answer.body.length} bytes (record ${recordBytes(launch, session)} bytes)`);
    if (answer.status !== 200) throw new Error(`GET /language answered ${answer.status}`);
    if (answer.ms < FLOOR_MS) throw new Error(`the first answer took ${answer.ms} ms, under the ${FLOOR_MS} ms floor: the record is too small for this machine`);
  });
  if (firstMs < FLOOR_MS) throw new Error(`the record does not make /language take ${FLOOR_MS} ms (${firstMs} ms); no verdict`);
  await steps.step("switch on: a second request for the same record size is answered from the cache", CACHED_MS, async () => {
    const answer = await call(origin, "GET", languagePath(session));
    console.log(`language_load: route, switch on — same record size again ${answer.ms} ms`);
    if (answer.ms > CACHED_MS) throw new Error(`the second answer took ${answer.ms} ms, over ${CACHED_MS} ms`);
  });
  const size = await grow(api, session, launch);
  await steps.step("switch on: requests sent together share one computation", 600_000, async () => {
    const started = Date.now();
    const pair = await Promise.all([call(origin, "GET", languagePath(session)), call(origin, "GET", languagePath(session))]);
    const wall = Date.now() - started;
    console.log(`language_load: route, switch on — record grown to ${size} bytes; two requests sent together answered in ${pair[0].ms} ms and ${pair[1].ms} ms (${wall} ms wall; one answer took ${firstMs} ms)`);
    if (wall > SHARED_FACTOR * firstMs) throw new Error(`the pair took ${wall} ms, over ${SHARED_FACTOR} times one answer (${firstMs} ms): the computation was not shared`);
  });
  // The loaded phase attaches to a record whose size no cache holds.
  console.log(`language_load: the record grown to ${await grow(api, session, launch)} bytes; no cached view holds this size`);
}

async function expectEmpty(origin: string, session: string, what: string): Promise<void> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const answer = await call(origin, "GET", languagePath(session));
    const view = parseView(answer);
    console.log(`language_load: route, ${what} — answer ${attempt}: ${answer.ms} ms, ${view.lines.length} lines, last_seq ${view.last_seq}`);
    if (answer.status !== 200 || view.lines.length !== 0 || view.last_seq !== -1) throw new Error(`answer ${attempt} was not the empty view: ${answer.status} ${answer.body.slice(0, 120)}`);
    if (answer.ms > EMPTY_MS) throw new Error(`answer ${attempt} took ${answer.ms} ms, over ${EMPTY_MS} ms`);
  }
}

async function routeSwitchOff(origin: string, session: string): Promise<void> {
  const patched = await call(origin, "PATCH", `/api/session/${encodeURIComponent(session)}`, { language: false });
  if (patched.status !== 200) throw new Error(`PATCH language=false answered ${patched.status} ${patched.body.slice(0, 120)}`);
  await steps.step("switch off: the route answers the empty view in under 100 ms", EMPTY_MS, () => expectEmpty(origin, session, "switch off"));
}

// ── the language requests of the large pane ────────────────────────────────────────────────────────

const languageRequests = (session: string): Tracked[] => net.tracked.filter((entry) => entry.method === "GET" && entry.path === languagePath(session));
const heldMs = (entry: Tracked) => (entry.tEnd ?? Date.now()) - entry.t0;

/** The most /language requests the large pane had outstanding at once. */
function peakHeld(requests: Tracked[]): number {
  const edges = requests.flatMap((entry) => [[entry.t0, 1], [entry.tEnd ?? Date.now(), -1]] as const).sort((left, right) => left[0] - right[0] || left[1] - right[1]);
  let now = 0;
  let peak = 0;
  for (const [, delta] of edges) { now += delta; peak = Math.max(peak, now); }
  return peak;
}

/** Requests, other than turn POSTs and /language itself, sent while a language request was outstanding that took a second or
 *  more to answer: an editor read or a pane attach waiting behind it. */
function waitedBehind(requests: Tracked[]): Tracked[] {
  return net.tracked.filter((entry) => !requests.includes(entry) && !isTurnPost(entry)
    && requests.some((lang) => entry.t0 >= lang.t0 && entry.t0 <= (lang.tEnd ?? Date.now()))
    && ((entry.tResponse ?? Date.now()) - entry.t0) >= WAITED_MS);
}

/** The /language requests as the daemon's socket saw them: the host's own connection to the daemon, which neither Chromium nor the page sees. */
const daemonLanguage = (session: string) => (relay?.requests ?? []).filter((entry) => entry.method === "GET" && entry.path.split("?")[0] === languagePath(session));

function printDaemonSide(session: string, mark: number): void {
  const seen = daemonLanguage(session);
  console.log(`language_load: /language requests at the daemon's socket — ${seen.length} seen${relay ? `; ${relay.describe()}` : ""}`);
  for (const entry of seen) {
    console.log(`  GET ${entry.path.split("?")[0]} seen +${entry.seenAt - mark} ms, first byte ${entry.answeredAt === null ? "never" : `+${entry.answeredAt - entry.seenAt} ms`}, status ${entry.status ?? "none"}, ${entry.complete ? "whole" : "not whole"}${entry.cutAt === null ? "" : `, cut by the host +${entry.cutAt - entry.seenAt} ms`}`);
  }
}

function printLanguage(session: string, mark: number): void {
  const requests = languageRequests(session);
  console.log(`language_load: /language requests of the large pane — ${requests.length} sent, at most ${peakHeld(requests)} outstanding at once`);
  for (const entry of requests) {
    console.log(`  GET ${entry.path} sent +${entry.t0 - mark} ms, answered ${entry.tResponse === null ? "never" : `+${entry.tResponse - entry.t0} ms`}, ended ${entry.tEnd === null ? "no" : `+${entry.tEnd - entry.t0} ms`}, held ${heldMs(entry)} ms`);
  }
  const ended = requests.filter((entry) => entry.tEnd !== null).sort((left, right) => (left.tEnd as number) - (right.tEnd as number));
  if (requests.length >= 2 && ended.length >= 2) console.log(`language_load: request ${requests.indexOf(ended[0]) + 1} of ${requests.length} (in the order sent) finished first`);
}

// ── the window ─────────────────────────────────────────────────────────────────────────────────────

const connected = (win: Page, pane: number, session: string) => until(`pane ${pane} connected`, STREAM_BOUND, () => paneState(win, pane), (state) => state?.sessionId === session && state.connection === String(PaneDrawnConnection.CONNECTED));

async function attachStreaming(win: Page, pane: number, session: string): Promise<void> {
  await splitLargest(win, pane);
  await startAttach(win, pane, session);
  await steps.step(`pane ${pane} stream attached`, ATTACH_BOUND, async () => { await connected(win, pane, session); });
}

/** The three triggers round 2 names, spaced apart so the controller's 200 ms debounce does not merge them. */
async function triggers(win: Page): Promise<void> {
  await steps.step("a message sent in the large pane ends its turn at once", READ_BOUND, async () => {
    await focusPane(win, 1);
    await sendFromPane(win, 1, "ok");
    await until("the large pane's turn parked", READ_BOUND * 2, () => paneState(win, 1), (state) => !!state?.parkReason);
  });
  await sleep(400);
  await steps.step("/language open in the large pane", READ_BOUND, async () => {
    await sendFromPane(win, 1, "/language open");
    await win.locator('[data-lang="1"]').first().waitFor({ state: "visible", timeout: READ_BOUND });
  });
  await sleep(400);
  await steps.step("the Language lens chip clicked again", READ_BOUND, async () => {
    await win.locator(`[data-lens-chip="${GraphMode.Structure}"]`).first().click();
    await sleep(300);
    await win.locator(`[data-lens-chip="${GraphMode.Language}"]`).first().click();
    await win.locator('[data-lang="1"]').first().waitFor({ state: "visible", timeout: READ_BOUND });
  });
  // `/language open` reveals the meta view in place of the panes; the editor step needs the panes back (⌘M toggles it).
  await steps.step("the meta view closed, the panes drawn again", READ_BOUND, async () => {
    await win.keyboard.press("Meta+m");
    await win.locator('[data-pane="2"]').first().waitFor({ state: "visible", timeout: READ_BOUND });
  });
}

const lensText = (win: Page) => win.locator('[data-lang="1"]').first().textContent({ timeout: 2_000 }).then((text) => text ?? "");

/** The language lens draws its off state: its header says "language off". */
async function lensDrawsOff(win: Page): Promise<void> {
  await until("the lens header reads language off", READ_BOUND, () => lensText(win).catch(() => ""), (text) => text.includes("language off"));
}

async function loadedPhase(app: ElectronApplication, win: Page, api: Session, large: string, shots: string): Promise<number> {
  const roots = [editorWorkspace("lang"), smallWorkspace("lang-b")];
  const streaming = await Promise.all(roots.map((root, index) => createSession(api, `language-load-stream-${index + 2}`, root, true)));
  const mark = Date.now();
  await startAttach(win, 1, large);
  await steps.step("pane 1 (the large session) attached", ATTACH_BOUND, async () => { await connected(win, 1, large); });
  await attachStreaming(win, 2, streaming[0]);
  await attachStreaming(win, 3, streaming[1]);
  for (const session of streaming) void api.post(`/api/session/${session}/turn`, { text: "run the script" }).catch(() => undefined);
  for (const pane of [2, 3]) {
    const before = (await paneState(win, pane))?.envelopes ?? 0;
    await steps.step(`pane ${pane} receives its streaming turn`, ATTACH_BOUND, async () => {
      await until(`pane ${pane} envelopes grow`, ATTACH_BOUND, () => paneState(win, pane), (state) => (state?.envelopes ?? 0) >= before + 5);
    });
  }
  console.log(`language_load: loaded — ${net.streamsOpen(1).length} streams open before the editor; /language requests so far ${languageRequests(large).length}`);
  await triggers(win);
  const ctx: Ctx = { win, net, steps, save: () => app.evaluate(({ Menu }) => { Menu.getApplicationMenu()?.getMenuItemById("menu-save")?.click(); }) };
  const state = await paneState(win, 2);
  await exercise(ctx, { root: state?.workspacePath ?? roots[0], session: streaming[0], pane: 2, label: "editor" });
  await win.screenshot({ path: join(shots, "end.png") });
  if (SWITCH === "off") {
    await steps.step("every /language request of the large pane settles within 100 ms", EMPTY_MS, () => {
      // A request holds a connection from the request line to the answer at the daemon's socket, which is what the route's property is
      // about (it reads no record). The page's own time to settle one also carries what the drawing thread is doing then: the attach of
      // the large pane replays its record, and one answer the daemon gave in 0 ms reached the controller 127 ms later in a run of sprint
      // 701. So the page's time is held to the 5 s every other read has, and the 100 ms is the daemon's.
      const slow = languageRequests(large).filter((entry) => heldMs(entry) > READ_BOUND);
      if (slow.length > 0) return Promise.reject(new Error(`${slow.length} of ${languageRequests(large).length} took the page over ${READ_BOUND} ms to settle: ${slow.map((entry) => `${heldMs(entry)} ms`).join(", ")}`));
      const late = daemonLanguage(large).filter((entry) => entry.answeredAt === null || entry.answeredAt - entry.seenAt > EMPTY_MS);
      if (late.length > 0) return Promise.reject(new Error(`${late.length} of ${daemonLanguage(large).length} /language request(s) at the daemon's socket were not answered within ${EMPTY_MS} ms`));
      return Promise.resolve();
    });
    await steps.step("the lens draws its off state", READ_BOUND, async () => {
      await focusPane(win, 1);
      if (!await win.locator('[data-lang="1"]').first().isVisible().catch(() => false)) await sendFromPane(win, 1, "/language open");
      await win.locator('[data-lang="1"]').first().waitFor({ state: "visible", timeout: READ_BOUND });
      await lensDrawsOff(win);
    });
  }
  return mark;
}

/** Switch on, at the end: the toggle in the lens header, as a person turns it off; then the route and the lens. */
/** Nothing outstanding and nothing sent for 600 ms (the controller's debounce is 200 ms and a cached answer takes a few): no answer is on its way. */
async function languageQuiet(session: string): Promise<void> {
  const lastTouch = () => Math.max(0, ...languageRequests(session).flatMap((entry) => [entry.t0, entry.tEnd ?? Date.now()]));
  await until("no /language request outstanding or recent", 240_000, () => Promise.resolve({ open: languageRequests(session).filter((entry) => entry.tEnd === null).length, quiet: Date.now() - lastTouch() }), (state) => state.open === 0 && state.quiet >= 600);
}

const switchEnabled = (win: Page) => win.evaluate<boolean | null>("(function () { var c = window.__vm.get(1); return c ? c.snapshot().languageEnabled : null; })()");

async function toggleOffFromLens(win: Page, origin: string, session: string): Promise<void> {
  await steps.step("the switch turned off from the lens header: the pane's switch reads off", READ_BOUND, async () => {
    await focusPane(win, 1);
    if (!await win.locator('[data-lang="1"]').first().isVisible().catch(() => false)) await sendFromPane(win, 1, "/language open");
    const lens = win.locator('[data-lang="1"]').first();
    await lens.waitFor({ state: "visible", timeout: READ_BOUND });
    await languageQuiet(session);
    await lens.getByText("language on", { exact: true }).first().click();
    await until("the pane's switch reads off", READ_BOUND, () => switchEnabled(win), (enabled) => enabled === false);
  });
  // The header follows the switch (sprint 703: `LanguageLens.tsx` reads `languageEnabled` through `useLanguageEnabled`, a `useSyncExternalStore` over
  // the controller's `subscribe`), so a flip redraws it with no envelope, topology or language change. Before sprint 703 the lens re-rendered only when the
  // stream store changed (App.tsx `publish`), so what redrew the header in a passing run was an answer to a /language request sent just before the flip.
  // The step still clicks with no /language request outstanding or about to be sent (`languageQuiet`), so no answer can redraw the header and what a person
  // sees is what is read.
  await steps.step("the switch turned off from the lens header: the lens draws its off state", READ_BOUND, async () => {
    try {
      await lensDrawsOff(win);
    } catch (err) {
      const now = await switchEnabled(win);
      throw new Error(`${(err as Error).message.split("; last read")[0]}; the pane's switch is ${now === false ? "off" : "not off"} and the header is still on: the lens did not re-render when the switch flipped`);
    }
  });
  await steps.step("the switch turned off from the lens header: the route answers the empty view in under 100 ms", EMPTY_MS, () => expectEmpty(origin, session, "after the lens toggle"));
}

// ── the verdict ────────────────────────────────────────────────────────────────────────────────────

function printVerdicts(): void {
  console.log("language_load: step | bound ms | took ms | verdict");
  for (const verdict of verdicts) console.log(`  ${verdict.name} | ${verdict.bound} | ${verdict.ms} | ${verdict.ok ? "ok" : `MISSED: ${verdict.why}`}`);
}

/** The longest a request of the large pane's /language held a connection. */
const longest = (requests: Tracked[]) => Math.max(0, ...requests.map(heldMs));

function printFailure(session: string, language: boolean): void {
  const requests = languageRequests(session);
  const held = requests.filter((entry) => heldMs(entry) >= FLOOR_MS);
  const waited = waitedBehind(held);
  const failed = verdicts.filter((entry) => !entry.ok);
  console.error(`language_load: FAIL (${language ? "language" : "not the language"}, switch ${SWITCH}) — ${failed.length} step(s) missed; ${requests.length} /language request(s) of the large pane, ${held.length} held a connection for at least ${FLOOR_MS} ms (longest ${longest(requests)} ms, at most ${peakHeld(requests)} outstanding at once); ${waited.length} request(s) waited behind them`);
  for (const entry of waited) console.error(`  waited: ${entry.method} ${entry.path} (${entry.type}) sent while /language was outstanding, ${(entry.tResponse ?? Date.now()) - entry.t0} ms to ${entry.tResponse === null ? "no answer" : "its answer"}`);
  for (const entry of failed) console.error(`  missed: ${entry.name} (bound ${entry.bound} ms): ${entry.why}${entry.pending?.length ? `; ${entry.pending.length} pending then` : ""}`);
}

/** 0 when every step held; 1 when a step missed while a /language request of the large pane held a connection for at least
 *  10 s and another request waited behind it; 2 otherwise (a miss the language does not explain). A missed quit alone is 2. */
function verdict(session: string): number {
  const requests = languageRequests(session);
  if (verdicts.every((entry) => entry.ok)) {
    console.log(`language_load: ok (switch ${SWITCH}) — every step held; the large pane sent ${requests.length} /language request(s), the longest held ${longest(requests)} ms`);
    return 0;
  }
  const held = requests.filter((entry) => heldMs(entry) >= FLOOR_MS);
  const language = held.length > 0 && waitedBehind(held).length > 0 && verdicts.some((entry) => !entry.ok && entry.name !== "quit");
  printFailure(session, language);
  return language ? 1 : 2;
}

async function run(app: ElectronApplication, launch: Launch, shots: string): Promise<number> {
  const win = await app.firstWindow({ timeout: 30_000 });
  // Before the page's own scripts run where they can: the controller's requests are the window host's, which Chromium never sees.
  await net.watchClient(win, 1);
  await waitForApp(win);
  win.setDefaultTimeout(10_000);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setContentSize(1512, 945); });
  const origin = new URL(win.url()).origin;
  net.watch(win, origin, 1);
  const api = sessionApi(origin);
  const sizing = await calibrate(api, origin, launch);
  const large = await generate(api, launch, sizing);
  if (SWITCH === "on") await routeSwitchOn(api, origin, launch, large);
  else await routeSwitchOff(origin, large);
  const mark = await loadedPhase(app, win, api, large, shots);
  // Whatever the window left computing finishes before the switch is turned off and before the quit, so the toggle's re-render is not
  // one a late answer causes, and the quit step times the quit.
  await until("no /language request still outstanding", 240_000, () => Promise.resolve(languageRequests(large).filter((entry) => entry.tEnd === null)), (open) => open.length === 0).catch(() => undefined);
  if (SWITCH === "on") await toggleOffFromLens(win, origin, large);
  await reportTracker("language_load", net, steps, [1], null);
  printVerdicts();
  printLanguage(large, mark);
  printDaemonSide(large, mark);
  for (const entry of waitedBehind(languageRequests(large).filter((item) => heldMs(item) >= FLOOR_MS))) console.log(`  waited behind /language: ${entry.method} ${entry.path} (${entry.type}), ${(entry.tResponse ?? Date.now()) - entry.t0} ms`);
  console.log(`language_load: sizing — ${sizing.usPerChar.toFixed(3)} us per sent character; ${sizing.turns * TURN_CHARS} characters sent in ${sizing.turns} turns of ${TURN_CHARS} (${sizing.chars} wanted for ${TARGET_S} s)`);
  await quit(app, launch, steps, QUIT_BOUND, "language_load");
  return verdict(large);
}

async function main(): Promise<void> {
  if (SWITCH !== "on" && SWITCH !== "off") throw new Error(`LANGUAGE_LOAD_SWITCH=${SWITCH}: "on" or "off"`);
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const shots = join(__dirname, "..", "..", "runs", "packaged", `sprint-663-${stamp}-${SWITCH}`);
  mkdirSync(shots, { recursive: true });
  const launch = launchArgs();
  const probe = watchDaemon(launch); // the daemon relay (sprint 697): also holds a route when LOAD_PLANT_HANG is set, and writes the pool peaks when SUBSTRATE_POOL_STATS_DIR is set
  relay = probe;
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 2;
  try {
    code = await run(app, launch, shots);
  } catch (err) {
    console.error(`language_load: FAIL (no verdict) — ${(err as Error).message}`);
    printVerdicts();
  } finally {
    console.log(`language_load: ${probe.describe()}`);
    probe.stop();
    await app.close().catch(() => undefined);
    launch.cleanup({ keep: code !== 0 });
  }
  process.exit(code);
}

void main();
