// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Loaded rig and scripted CLI card pick, input, exit and cancellation.

import { join } from "node:path";
import type { ElectronApplication, Page } from "playwright";
import { waitForApp } from "../library/window_reading";
import { Steps, pollUntil } from "../library/step_verdicts";
import { daemonAt } from "../library/daemon_client";
import { splitLargest, clickInPage } from "../library/pane_driving";
import { Network, pendingLine, type Tracked } from "../library/request_tracker";
import {
  ATTACH_BOUND,
  createSession,
  smallWorkspace,
  type Session,
  type TurnStart,
} from "../library/streaming_sessions";
import { PoolOccupancy, mostAtOnce } from "./pool_occupancy";
import { pickCli, rosterListsCli, told, waitCard, watchCard } from "./signin_card";
import { streamPanes } from "./stream_panes";

export const CLI = "codex";
export const PANES = Number(process.env.PANES ?? 6);
export const TURNS = (process.env.SIGNIN_TURNS ?? "node") as TurnStart;
const FIRST_STREAM_PANE = 3;
export const CARD_A = 1;
export const CARD_B = 2;
export const CARD_BOUND = 5_000;
export const FRAME_BOUND = 5_000;
export const ECHO_BOUND = 2_000;
export const EXIT_BOUND = 2_000;
export const ANSWER_BOUND = 5_000;
const LATE = 30_000;
const ECHO_GRACE = 10_000;
const KEYS = 20;
const KEY_MS = 50;
const TYPED = "abcdefghijklmnopqrst";
const PROMPT = "Enter code: ";

export const net = new Network();
export const waitingLines = () => net.pendingNow().map((entry) => pendingLine(entry));
export const steps = new Steps(undefined, waitingLines);
export const pool = new PoolOccupancy(net, "signin_load");

const ROUTES = {
  status: new RegExp(`^/api/cli/${CLI}/status$`),
  start: new RegExp(`^/api/cli/${CLI}/pty/start$`),
  stream: new RegExp(`^/api/cli/${CLI}/pty/stream/[^/]+$`),
  stdin: new RegExp(`^/api/cli/${CLI}/pty/stdin/[^/]+$`),
  close: new RegExp(`^/api/cli/${CLI}/pty/close/[^/]+$`),
};

const sent = (route: keyof typeof ROUTES, method: string, since: number): Tracked[] =>
  net.tracked
    .filter(
      (entry) =>
        entry.win === 1 &&
        entry.t0 >= since &&
        entry.method === method &&
        ROUTES[route].test(entry.path.split("?")[0]),
    )
    .sort((a, b) => a.t0 - b.t0);

const answeredIn = (entry: Tracked | undefined): number | null =>
  entry && entry.tResponse !== null ? entry.tResponse - entry.t0 : null;

const verdictOf = (name: string, bound: number, ms: number | null, what: string) => {
  const ok = ms !== null && ms <= bound;
  steps.verdicts.push({
    name,
    bound,
    ms: ms ?? bound,
    ok,
    why: ms === null ? `${what} never happened` : `${what} took ${ms} ms`,
    streams: "",
    ...(ok ? {} : { pending: waitingLines() }),
  });
};

interface Rig {
  win: Page;
  api: Session;
  sessions: string[];
}

export async function setUp(app: ElectronApplication): Promise<Rig> {
  const win = await app.firstWindow({ timeout: 30_000 });
  await net.watchClient(win, 1);
  await waitForApp(win);
  win.setDefaultTimeout(10_000);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setContentSize(1512, 945);
  });
  const origin = new URL(win.url()).origin;
  pool.port = new URL(origin).port;
  net.watch(win, origin, 1);
  const api = daemonAt(origin);
  await pollUntil(
    `pane ${CARD_A}'s roster lists ${CLI}`,
    ATTACH_BOUND,
    () => rosterListsCli(win, CARD_A, CLI),
    (listed) => listed,
  );
  await splitLargest(win, CARD_B);
  await pollUntil(
    `pane ${CARD_B}'s roster lists ${CLI}`,
    ATTACH_BOUND,
    () => rosterListsCli(win, CARD_B, CLI),
    (listed) => listed,
  );
  await watchCard(win, CARD_A, TYPED, PROMPT);
  await watchCard(win, CARD_B, TYPED, PROMPT);
  const sessions = await Promise.all(
    Array.from({ length: PANES }, (_, index) =>
      createSession(api, `signin-${index + 1}`, smallWorkspace(`signin${index + 1}`), true),
    ),
  );
  await streamPanes(win, api, sessions, FIRST_STREAM_PANE, TURNS, steps);
  return { win, api, sessions };
}

interface Opened {
  pickAt: number;
  startAt: number | null;
  drawn: number | null;
  frame: number | null;
}

const missedStep = (name: string, bound: number, why: string) =>
  steps.verdicts.push({
    name,
    bound,
    ms: bound,
    ok: false,
    why,
    streams: "",
    pending: waitingLines(),
  });

async function firstFrame(
  win: Page,
  pane: number,
  label: string,
  pickAt: number,
): Promise<number | null> {
  const start = sent("start", "POST", pickAt)[0];
  const name = `${label}: the first frame arrives within 5 s of the start`;
  let frame: number | null = null;
  if (start) {
    const after = await waitCard(
      win,
      pane,
      `${label}: the first frame`,
      LATE,
      (card) => card.firstFrameAt !== null,
    );
    frame = after?.firstFrameAt != null ? after.firstFrameAt - start.t0 : null;
  }
  const stream = sent("stream", "GET", pickAt)[0];
  console.log(
    `signin_load: ${label}: pty start ${told(start)}; stream ${stream ? (stream.tResponse === null ? "never opened" : `opened ${stream.tResponse - stream.t0} ms after it was sent`) : "never requested"}; first frame ${frame === null ? "never arrived" : `${frame} ms after the start was sent`}`,
  );
  if (start) verdictOf(name, FRAME_BOUND, frame, "the first frame");
  else missedStep(name, FRAME_BOUND, "the pty start was never sent");
  return frame;
}

export async function openCard(win: Page, pane: number, label: string): Promise<Opened | null> {
  let pickAt = 0;
  pool.record(`${label}: before the pick`);
  if (
    !(await steps.step(`${label}: pick ${CLI} in pane ${pane}`, ATTACH_BOUND, async () => {
      pickAt = await pickCli(win, pane, CLI);
    }))
  )
    return null;
  const read = await waitCard(
    win,
    pane,
    `${label}: the card drawn`,
    LATE,
    (card) => card.drawnAt !== null,
  );
  const drawn = read?.drawnAt != null ? read.drawnAt - pickAt : null;
  console.log(
    `signin_load: ${label}: status probe ${told(sent("status", "GET", pickAt)[0], pickAt)}; the card ${drawn === null ? "never drew" : `drew ${drawn} ms after the pick`}`,
  );
  verdictOf(
    `${label}: the card is drawn within 5 s of the pick`,
    CARD_BOUND,
    drawn,
    "the card's draw",
  );
  pool.record(`${label}: the card drawn or past its bound`);
  const frame = await firstFrame(win, pane, label, pickAt);
  return { pickAt, startAt: sent("start", "POST", pickAt)[0]?.t0 ?? null, drawn, frame };
}

function skipTyping(label: string): void {
  missedStep(
    `${label}: each typed byte echoes within 2 s`,
    ECHO_BOUND,
    "the card had no first frame to type at",
  );
  missedStep(
    `${label}: the exit shows within 2 s of Enter`,
    EXIT_BOUND,
    "the card had no first frame to type at",
  );
  missedStep(
    `${label}: the second status answers within 5 s`,
    ANSWER_BOUND,
    "the card had no first frame to type at",
  );
}

async function typeKeys(win: Page, pane: number, shots: string, label: string): Promise<void> {
  await win.locator(`[data-signin-gate-card="${pane}"]`).evaluate((card) => {
    (card as HTMLElement).focus();
  });
  const typeAt = Date.now();
  await win.keyboard.type(TYPED, { delay: KEY_MS });
  const typedAt = Date.now();
  const settle = await waitCard(
    win,
    pane,
    `${label}: the echoes`,
    ECHO_BOUND + ECHO_GRACE,
    (card) => card.echo.length >= KEYS,
  );
  pool.record(`${label}: ${KEYS} keystrokes typed, ${settle?.echo.length ?? 0} echoed`);
  await win
    .locator(`[data-signin-gate-card="${pane}"]`)
    .screenshot({ path: join(shots, `card-${pane}.png`) })
    .catch(() => undefined);
  const keys = (settle?.keys ?? [])
    .filter((key) => key.at >= typeAt && key.key.length === 1)
    .slice(0, KEYS);
  const delays = keys.map((key, index) =>
    settle?.echo[index] !== undefined ? settle.echo[index] - key.at : null,
  );
  const stdin = sent("stdin", "POST", typeAt);
  console.log(
    `signin_load: ${label}: typed ${keys.length} of ${KEYS} keystrokes over ${typedAt - typeAt} ms; ${stdin.length} stdin request(s) sent, ${stdin.filter((entry) => entry.tResponse !== null).length} answered, the most in flight at once ${mostAtOnce(stdin)}, slowest answer ${stdin.reduce((worst, entry) => Math.max(worst, (entry.tResponse ?? Date.now()) - entry.t0), 0)} ms`,
  );
  console.log(
    `signin_load: ${label}: echo delay per keystroke (ms from keydown): ${delays.map((delay, index) => `${TYPED[index]}=${delay ?? "never"}`).join(" ")}`,
  );
  const missing = delays.length < KEYS || delays.some((delay) => delay === null);
  verdictOf(
    `${label}: each typed byte echoes within 2 s`,
    ECHO_BOUND,
    missing ? null : Math.max(...delays.map((delay) => delay ?? 0)),
    `the slowest echo (${keys.length} of ${KEYS} keystrokes typed)`,
  );
}

async function pressEnter(win: Page, pane: number, label: string): Promise<void> {
  const enterAt = Date.now();
  await win.keyboard.press("Enter");
  const exited = await waitCard(
    win,
    pane,
    `${label}: the exit`,
    EXIT_BOUND + LATE,
    (card) => card.exitAt !== null,
  );
  const enterKey = (exited?.keys ?? [])
    .filter((key) => key.key === "Enter" && key.at >= enterAt - 50)
    .pop();
  const exitMs = exited?.exitAt != null ? exited.exitAt - (enterKey?.at ?? enterAt) : null;
  verdictOf(`${label}: the exit shows within 2 s of Enter`, EXIT_BOUND, exitMs, "the exit");
  const secondStatus = () => Promise.resolve(sent("status", "GET", enterAt)[0]);
  const second = await pollUntil(
    `${label}: the second status answered`,
    ANSWER_BOUND,
    secondStatus,
    (entry) => entry?.tResponse != null,
  ).catch(secondStatus);
  console.log(
    `signin_load: ${label}: the exit ${exitMs === null ? "never showed" : `showed ${exitMs} ms after Enter`}; second status ${told(second, enterAt)}`,
  );
  verdictOf(
    `${label}: the second status answers within 5 s`,
    ANSWER_BOUND,
    answeredIn(second),
    "the second status",
  );
  pool.record(`${label}: after the exit`);
}

export async function typeAndExit(
  win: Page,
  pane: number,
  shots: string,
  opened: Opened,
): Promise<void> {
  const label = `card ${pane}`;
  if (opened.frame === null) {
    skipTyping(label);
    return;
  }
  await typeKeys(win, pane, shots, label);
  await pressEnter(win, pane, label);
}

export async function cancelCard(win: Page, pane: number, opened: Opened): Promise<void> {
  const label = `card ${pane}`;
  const name = `${label}: the cancel's close answers within 5 s`;
  if (opened.drawn === null) {
    missedStep(name, ANSWER_BOUND, "the card was never drawn, so it had no cancel");
    return;
  }
  const cancelAt = Date.now();
  await clickInPage(
    win.locator(`[data-signin-gate-card="${pane}"] button`).filter({ hasText: "cancel" }).first(),
  );
  const closed = () => Promise.resolve(sent("close", "POST", cancelAt)[0]);
  const close = await pollUntil(
    `${label}: the close`,
    ANSWER_BOUND + LATE,
    closed,
    (entry) => entry?.tResponse != null,
  ).catch(closed);
  console.log(`signin_load: ${label}: cancel's close ${told(close, cancelAt)}`);
  verdictOf(name, ANSWER_BOUND, answeredIn(close), "the cancel's close");
  pool.record(`${label}: after the cancel`);
}
