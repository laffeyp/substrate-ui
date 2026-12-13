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
import { existsSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import * as net from "node:net";
import { join } from "node:path";
import type { ElectronApplication, Page } from "playwright";
import { PaneDrawnConnection, type Signal } from "../../../web/vocabulary/signals.gen";
import { POOL_STATS_DIR_ENV } from "../../../electron/window_host/requests";
import { daemonAt, daemonOf } from "../../library/daemon_client";
import { backendPids } from "../../library/process_lookup";
import { bigWorkspace } from "../../library/code_fixture_workspace";
import { scratchDir } from "../../library/scratch_folders";
import type { Launch } from "../../library/launch";
import { watchDaemon } from "../../library/daemon_relay";
import { isTurnPost, Network, type Tracked } from "../../library/request_tracker";

export {
  heldRequests,
  isTurnPost,
  Network,
  pendingLine,
  reportTracker,
  timedOut,
  type Tracked,
} from "../../library/request_tracker";
import { pollUntil, READ_BOUND, sleep, Steps } from "../../library/step_verdicts";

export {
  pollUntil as until,
  POLL_MS,
  READ_BOUND,
  sleep,
  Steps,
  type Verdict,
} from "../../library/step_verdicts";
import type { DaemonWatch, HangPlant, RelayRequest } from "../../library/daemon_relay_contract";

export { watchDaemon } from "../../library/daemon_relay";
export type {
  DaemonWatch,
  HangPlant,
  RelayRequest,
  RequestMatch,
} from "../../library/daemon_relay_contract";

export const WATCH_BOUND = 2_000;
export const REPLY_BOUND = 10_000;
export const ATTACH_BOUND = 10_000;
export const QUIT_BOUND = 3_000;
export const STREAM_LINES = 1_500;
// One line every 0.2 s for 5 minutes: the turn is still running when the last step ends.
export const STREAM_COMMAND = `i=0; while [ $i -lt ${STREAM_LINES} ]; do i=$((i+1)); echo "budget tick $i abcdefghijklmnopqrstuvwxyz"; sleep 0.2; done`;
export const BIG_TEXT_LINES = 100_000;
export const BIG_BIN_BYTES = 3 * 1024 * 1024;
export const BIG_TEXT_LAST = `line ${String(BIG_TEXT_LINES).padStart(7, "0")}`;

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

// ── steps and their verdicts
// ──────────────────────────────────────────────────────────────────────

// ── reading and driving a window
// ──────────────────────────────────────────────────────────────────

export interface PaneState {
  sessionId: string | null;
  connection: string;
  parkReason: string | null;
  workspacePath: string | null;
  envelopes: number;
}

export const paneState = (win: Page, pane: number) =>
  win.evaluate<PaneState | null>(`(function () {
  var c = window.__vm.get(${pane});
  if (!c) return null;
  var s = c.snapshot();
  return { sessionId: s.sessionId, connection: s.connection, parkReason: s.parkReason, workspacePath: s.workspacePath, envelopes: s.rawEnvelopes.length };
})()`);

/** Starts the attach and returns: the controller's own requests may queue, so the page's promise is
 * not awaited. */
export async function startAttach(win: Page, pane: number, sessionId: string): Promise<void> {
  await win.evaluate(`(function () {
    var vm = window.__vm;
    var c = vm.get(${pane}) || vm.spawn(${pane});
    c.attachExisting(${JSON.stringify(sessionId)});
    return null;
  })()`);
}

export const paneCount = (win: Page) =>
  win.evaluate<number>("document.querySelectorAll('[data-pane]').length");

export async function splitPane(win: Page, count: number): Promise<void> {
  await win.keyboard.press(count % 2 === 0 ? "Meta+d" : "Meta+Shift+d");
  await pollUntil(
    `${count} panes drawn`,
    10_000,
    () => paneCount(win),
    (shown) => shown === count,
  );
}

/** Splits the largest pane (the newest of equal ones) along its longer side, so `count` panes share
 *  the window evenly. `splitPane` halves whichever pane has the focus, which in a gate is the pane
 *  it made last: the eighth pane of a 1512 x 945 window is then 94 x 109 px, narrower than the
 *  pane's own 22 px side padding and the bar's 16 px, so its input bar is 0 px wide and a person
 *  could not type in it either (sprint 700). A gate that sends a message from each of eight panes
 *  splits this way. The pane is focused by the click event its own handler takes, so no point is
 *  hit-tested over a picker. */
export async function splitLargest(win: Page, count: number): Promise<void> {
  const wide = await win.evaluate<boolean>(`(function () {
    var best = null;
    Array.prototype.forEach.call(document.querySelectorAll('[data-pane]'), function (e) {
      var r = e.getBoundingClientRect(), area = r.width * r.height, id = Number(e.getAttribute('data-pane'));
      if (!best || area > best.area + 1 || (Math.abs(area - best.area) <= 1 && id > best.id)) best = { e: e, area: area, id: id, wide: r.width >= r.height };
    });
    best.e.click();
    return best.wide;
  })()`);
  await win.keyboard.press(wide ? "Meta+d" : "Meta+Shift+d");
  await pollUntil(
    `${count} panes drawn`,
    10_000,
    () => paneCount(win),
    (shown) => shown === count,
  );
}

export async function focusPane(win: Page, pane: number): Promise<void> {
  const box = await win.locator(`[data-pane="${pane}"]`).first().boundingBox();
  if (!box) throw new Error(`pane ${pane} has no box`);
  await win.mouse.click(box.x + Math.min(40, box.width / 2), box.y + Math.min(80, box.height / 2));
}

const editorShown = (win: Page) =>
  win.evaluate<boolean>(
    "Array.from(document.querySelectorAll('[data-editor-view]')).some(function (e) { return e.offsetParent !== null; })",
  );

export async function setEditor(win: Page, on: boolean, bound: number): Promise<void> {
  if ((await editorShown(win)) === on) return;
  await win.keyboard.press("Meta+Shift+E");
  await pollUntil(
    `the editor ${on ? "shown" : "hidden"}`,
    bound,
    () => editorShown(win),
    (shown) => shown === on,
  );
}

const treeRows = (win: Page) =>
  win.evaluate<string[]>(
    "Array.from(document.querySelectorAll('[data-tree-row]')).filter(function (e) { return e.offsetParent !== null; }).map(function (e) { return e.getAttribute('data-tree-row'); })",
  );
const codeText = (win: Page) =>
  win.evaluate<string>(
    "(function () { var h = Array.from(document.querySelectorAll('[data-editor-code]')).filter(function (e) { return e.offsetParent !== null; })[0] || document.querySelector('[data-editor-code]'); var r = h && h.shadowRoot; var c = r && r.querySelector('.cm-content'); return c ? c.textContent : ''; })()",
  );
const activeTab = (win: Page) =>
  win.evaluate<string | null>(
    "(function () { var t = document.querySelector('[data-editor-tab][data-active=\"1\"]'); return t ? t.getAttribute('data-editor-tab') : null; })()",
  );
const searchRows = (win: Page) =>
  win.evaluate<number>("document.querySelectorAll('[data-search-line]').length");

async function openTabNamed(win: Page, rel: string, shows: string): Promise<void> {
  await pollUntil(
    `the tree row ${rel}`,
    READ_BOUND,
    () => treeRows(win),
    (rows) => rows.includes(rel),
  );
  await win.locator(`[data-tree-row="${rel}"]`).first().click();
  await pollUntil(
    `${rel} active with its text`,
    READ_BOUND,
    async () => {
      const code = await codeText(win);
      return { tab: await activeTab(win), shown: code.includes(shows), code: code.slice(0, 60) };
    },
    (read) => read.tab === rel && read.shown,
  );
}

/** A slice read the gate makes for itself, as the lines and bytes views do for the person: from the
 *  gate's process, under the step's bound (sprint 706: the page opens no connection, so the read
 *  cannot start in the window). A read the daemon holds past the bound is a miss at the bound. */
async function sliceRead(win: Page, url: string): Promise<void> {
  const path = url.split("?")[0];
  const got = await daemonOf(win).call("GET", url, undefined, READ_BOUND);
  if (got.status !== 200)
    throw new Error(`${path} answered ${JSON.stringify({ status: got.status })}`);
}

// ── what a person does in one pane's editor
// ───────────────────────────────────────────────────────

export interface Workspace {
  root: string;
  session: string;
  pane: number;
  label: string;
}

/** What one window's editor run needs: the page, the bookkeeping, how a save reaches this window,
 *  and (optional) a screenshot taken when the search has settled, with the editor still open. */
export interface Ctx {
  win: Page;
  net: Network;
  steps: Steps;
  save: () => Promise<void>;
  shot?: () => Promise<void>;
  /** The window's number in `net` (default 1). */
  no?: number;
  /** More of what a person does in the editor, run once the search has settled, with the editor
   * still open. */
  after?: (ws: Workspace) => Promise<void>;
}

const at = (ws: Workspace, what: string) => `${ws.label} ${what}`;

async function typeAndSave(ctx: Ctx, ws: Workspace): Promise<void> {
  const typed = `budget-${ws.label.replace(/ /g, "-")}-needle `;
  await ctx.win.locator("[data-editor-code]").filter({ visible: true }).first().click();
  await ctx.win.keyboard.press("Meta+ArrowUp");
  await ctx.win.keyboard.type(typed);
  await ctx.save();
  await pollUntil(
    "save_me.txt on disk",
    READ_BOUND,
    () => Promise.resolve(readFileSync(join(ws.root, "save_me.txt"), "utf8")),
    (text) => text.startsWith(typed),
  );
}

async function scrollToEnd(win: Page): Promise<void> {
  await win.locator("[data-editor-code]").filter({ visible: true }).first().click();
  await win.keyboard.press("Meta+ArrowDown");
  await pollUntil(
    "the last line",
    READ_BOUND,
    () => codeText(win),
    (text) => text.includes(BIG_TEXT_LAST),
  );
}

async function exerciseFiles(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, steps } = ctx;
  const shown = await steps.step(at(ws, "open save_me.txt"), READ_BOUND, () =>
    openTabNamed(win, "save_me.txt", "save me"),
  );
  if (shown)
    await steps.step(at(ws, "type and save lands on disk"), READ_BOUND, () => typeAndSave(ctx, ws));
  const big = await steps.step(at(ws, `open big.txt (${BIG_TEXT_LINES} lines)`), READ_BOUND, () =>
    openTabNamed(win, "big.txt", "line 0000001"),
  );
  if (big)
    await steps.step(at(ws, "scroll big.txt to its end"), READ_BOUND, () => scrollToEnd(win));
}

async function exerciseSliceReads(ctx: Ctx, ws: Workspace): Promise<void> {
  const base = `/api/session/${encodeURIComponent(ws.session)}`;
  await ctx.steps.step(at(ws, "lines read of big.txt"), READ_BOUND, () =>
    sliceRead(ctx.win, `${base}/lines?path=big.txt&from=${BIG_TEXT_LINES - 1000}&count=1000`),
  );
  await ctx.steps.step(at(ws, "bytes read of big.bin"), READ_BOUND, () =>
    sliceRead(
      ctx.win,
      `${base}/bytes?path=big.bin&offset=${BIG_BIN_BYTES - 262_144}&length=262144`,
    ),
  );
}

async function exerciseWatch(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, net, steps } = ctx;
  const watchPath = `/api/session/${encodeURIComponent(ws.session)}/files/watch`;
  const watching = await steps.step(at(ws, "the watch stream opens"), READ_BOUND, async () => {
    // The watch is an `events` stream on the window link (sprint 691), read by the tracker; with
    // the client boundary unwatched the list below never holds it and the step would report "last
    // read 0" for a gate that forgot `net.watchClient` (sprint 705).
    if (!net.clientWatched(ctx.no ?? 1))
      throw new Error(
        `the client boundary of window ${ctx.no ?? 1} is not watched: the gate must call net.watchClient(page, ${ctx.no ?? 1}) before the editor opens, since the watch runs on the window link and not in Chromium's network`,
      );
    await pollUntil(
      "the files/watch response",
      READ_BOUND,
      () =>
        Promise.resolve(
          net.tracked.filter(
            (entry) =>
              entry.path.startsWith(watchPath) && entry.tResponse !== null && entry.tEnd === null,
          ).length,
        ),
      (open) => open > 0,
    );
    await sleep(800);
  });
  if (!watching) return;
  const name = `watch_${ws.label.replace(/ /g, "_")}.txt`;
  await steps.step(at(ws, "a file written on disk shows in the tree"), WATCH_BOUND, async () => {
    writeFileSync(join(ws.root, name), "written by the gate\n");
    await pollUntil(
      `the tree row ${name}`,
      WATCH_BOUND,
      () => treeRows(win),
      (rows) => rows.includes(name),
    );
  });
}

async function exerciseSearch(win: Page): Promise<void> {
  await win.keyboard.press("Meta+Shift+f");
  const box = win.locator('[data-search-input="query"]').first();
  await box.waitFor({ state: "visible", timeout: READ_BOUND });
  await box.fill("save me");
  await pollUntil(
    "a search row",
    READ_BOUND,
    () => searchRows(win),
    (rows) => rows > 0,
  );
}

/** Opens the editor in `ws.pane` and does there what a person does; leaves the editor again. */
export async function exercise(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, steps } = ctx;
  if (!(await steps.step(at(ws, "focus the pane"), READ_BOUND, () => focusPane(win, ws.pane))))
    return;
  if (
    !(await steps.step(at(ws, "open the editor"), READ_BOUND, () =>
      setEditor(win, true, READ_BOUND),
    ))
  )
    return;
  const listed = await steps.step(at(ws, "tree lists the workspace"), READ_BOUND, async () => {
    await pollUntil(
      "a tree row",
      READ_BOUND,
      () => treeRows(win),
      (rows) => rows.length > 0,
    );
  });
  if (listed) await exerciseFiles(ctx, ws);
  await exerciseSliceReads(ctx, ws);
  if (listed) await exerciseWatch(ctx, ws);
  await steps.step(at(ws, "search settles"), READ_BOUND, () => exerciseSearch(win));
  await ctx.shot?.();
  await ctx.after?.(ws);
  await steps.step(at(ws, "leave the editor"), READ_BOUND, () => setEditor(win, false, READ_BOUND));
}

// ── the editor families no round-1 step drives (card 657 round 2) ────────────────────────────────

/** Files the families open, written into the workspace beside `editorWorkspace`'s. */
export function addFamilyFiles(root: string): void {
  writeFileSync(
    join(root, "app.ts"),
    "export const answer: number = 42;\nexport function twice(n: number): number { return n * 2; }\n",
  );
  writeFileSync(join(root, "big.py"), "def answer():\n    return 42\n");
  writeFileSync(
    join(root, "GUIDE.md"),
    [
      "# Guide",
      "",
      "- [fam-py](big.py)",
      "- [fam-heading](#second-heading)",
      "",
      "## Second heading",
      "",
      "text under the heading",
      "",
    ].join("\n"),
  );
}

/** A request the window sent since `since` that the daemon answered; throws naming what is still
 * pending. */
async function answered(
  ctx: Ctx,
  since: number,
  what: string,
  bound: number,
  match: (entry: Tracked) => boolean,
): Promise<Tracked> {
  const no = ctx.no ?? 1;
  const found = () =>
    ctx.net.tracked.find(
      (entry) => entry.win === no && entry.t0 >= since && match(entry) && entry.tResponse !== null,
    ) ?? null;
  const sent = () =>
    ctx.net.tracked.filter((entry) => entry.win === no && entry.t0 >= since && match(entry));
  try {
    return (await pollUntil(
      `${what} answered`,
      bound,
      () => Promise.resolve(found()),
      (entry) => entry !== null,
    )) as Tracked;
  } catch (err) {
    const mine = sent();
    throw new Error(
      `${(err as Error).message.split("; last read")[0]}: ${mine.length ? mine.map((entry) => `${entry.method} ${entry.path} pending ${Date.now() - entry.t0} ms`).join(", ") : "no such request was sent"}`,
    );
  }
}

const diskText = (root: string, rel: string) =>
  Promise.resolve(readFileSync(join(root, rel), "utf8"));
const leftTab = (win: Page, tab: string) =>
  win.locator(`[data-editor-left-tab="${tab}"]`).first().click();

/** Search ▸ replace on a file on disk and undo; then on an unsaved buffer and undo (rows D09, D10,
 * D11, D12, D04). */
async function familyReplace(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, steps } = ctx;
  const query = win.locator('[data-search-input="query"]').first();
  const replace = win.locator('[data-search-input="replace"]').first();
  await steps.step(at(ws, "replace on a file on disk, then undo"), READ_BOUND * 2, async () => {
    // Round 1 left big.txt shown; the replace works on save_me.txt, which is shown while its buffer
    // is typed in.
    await leftTab(win, "files");
    await openTabNamed(win, "save_me.txt", "second line");
    await leftTab(win, "search");
    await query.fill("second line");
    await pollUntil(
      "a search row",
      READ_BOUND,
      () => searchRows(win),
      (rows) => rows > 0,
    );
    await replace.fill("2nd line");
    await win.locator('[data-search-replace="all"]').first().click();
    await pollUntil(
      "the disk after the replace",
      READ_BOUND,
      () => diskText(ws.root, "save_me.txt"),
      (text) => text.includes("2nd line") && !text.includes("second line"),
    );
    await win.locator("[data-search-undo]").first().click();
    await pollUntil(
      "the disk after the undo",
      READ_BOUND,
      () => diskText(ws.root, "save_me.txt"),
      (text) => text.includes("second line") && !text.includes("2nd line"),
    );
    // The undo's write lands on the record and the centre reads the file again; typing before that
    // read lands races it.
    await pollUntil(
      "the code after the undo's re-read",
      READ_BOUND,
      () => codeText(win),
      (text) => text.includes("second line") && !text.includes("2nd line"),
    );
    await sleep(300);
  });
  await steps.step(at(ws, "replace on an unsaved buffer, then undo"), READ_BOUND * 3, async () => {
    await win.locator("[data-editor-code]").filter({ visible: true }).first().click();
    await win.keyboard.press("Meta+ArrowDown");
    await win.keyboard.type("\nbuffer-only third line");
    await query.fill("buffer-only");
    await pollUntil(
      "a search row for the buffer",
      READ_BOUND,
      () => searchRows(win),
      (rows) => rows > 0,
    );
    await replace.fill("buffered");
    await win.locator('[data-search-replace="all"]').first().click();
    await pollUntil(
      "the disk after the buffer replace",
      READ_BOUND,
      () => diskText(ws.root, "save_me.txt"),
      (text) => text.includes("buffered third line"),
    );
    await win.locator("[data-search-undo]").first().click();
    await pollUntil(
      "the buffer after the undo",
      READ_BOUND,
      () => codeText(win),
      (text) => text.includes("buffer-only third line"),
    );
    await ctx.save();
    await pollUntil(
      "the disk after the save",
      READ_BOUND,
      () => diskText(ws.root, "save_me.txt"),
      (text) => text.includes("buffer-only third line"),
    );
  });
  // The next steps start with no replacement typed; a pane that never drew the field is already a
  // miss above.
  await replace.fill("", { timeout: 1_000 }).catch(() => undefined);
}

/** ⌥⌘F in the tree, and ⌘P (rows D03, D15, D16). */
async function familyFindAndOpen(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, steps } = ctx;
  await steps.step(at(ws, "tree find (⌥⌘F)"), READ_BOUND, async () => {
    await leftTab(win, "files");
    await win.locator('[data-tree-row="save_me.txt"]').first().click();
    const since = Date.now();
    await win.keyboard.press("Meta+Alt+f");
    const box = win.locator('[data-tree-find-input="1"]').first();
    await box.waitFor({ state: "visible", timeout: READ_BOUND });
    await box.fill("big");
    await answered(
      ctx,
      since,
      "the tree find",
      READ_BOUND,
      (entry) =>
        entry.method === "GET" &&
        entry.path.includes(`${encodeURIComponent(ws.session)}/files/find?q=big`),
    );
    await win.keyboard.press("Escape");
  });
  await steps.step(at(ws, "quick open (⌘P)"), READ_BOUND, async () => {
    const since = Date.now();
    await win.keyboard.press("Meta+p");
    const box = win.locator('[data-quick-input="1"]').first();
    await box.waitFor({ state: "visible", timeout: READ_BOUND });
    await answered(ctx, since, "the quick-open file list", READ_BOUND, (entry) =>
      entry.path.includes("/files/list"),
    );
    await answered(ctx, since, "the quick-open diff", READ_BOUND, (entry) =>
      entry.path.endsWith("/diff"),
    );
    await box.fill("save_me");
    await pollUntil(
      "the quick-open row save_me.txt",
      READ_BOUND,
      () =>
        win.evaluate<string[]>(
          "Array.from(document.querySelectorAll('[data-quick-row=\"match\"]')).map(function (e) { return e.getAttribute('data-path'); })",
        ),
      (rows) => rows.includes("save_me.txt"),
    );
    await win.keyboard.press("Escape");
  });
}

const languageName = (win: Page) =>
  win.evaluate<string | null>(
    "(function () { var e = document.querySelector('[data-status-language]'); return e ? e.textContent : null; })()",
  );

/** A file in a language the editor loads a grammar for (row P02): the chunk comes from the daemon's
 * origin. */
async function familyGrammar(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, net, steps } = ctx;
  const no = ctx.no ?? 1;
  await steps.step(at(ws, "a grammar chunk loads (app.ts)"), READ_BOUND, async () => {
    const since = Date.now();
    await leftTab(win, "files");
    await win.locator('[data-tree-row="app.ts"]').first().click();
    await pollUntil(
      "the status line names the language",
      READ_BOUND,
      () => languageName(win),
      (name) => !!name,
    );
    // The chunk's request starts with the placement; give it a moment to be sent, then it must not
    // be waiting.
    await sleep(500);
    const chunks = () =>
      net.tracked.filter(
        (entry) => entry.win === no && entry.t0 >= since && entry.path.startsWith("/assets/"),
      );
    await pollUntil(
      "no chunk request pending",
      READ_BOUND,
      () =>
        Promise.resolve(
          chunks().filter((entry) => entry.tResponse === null && entry.tEnd === null),
        ),
      (waiting) => waiting.length === 0,
    ).catch((err: unknown) => {
      throw new Error(
        `${(err as Error).message.split("; last read")[0]}: ${chunks()
          .filter((entry) => entry.tResponse === null)
          .map((entry) => `${entry.method} ${entry.path} pending ${Date.now() - entry.t0} ms`)
          .join(", ")}`,
      );
    });
    console.log(
      `  ${at(ws, "grammar")}: language ${JSON.stringify(await languageName(win))}; ${chunks().length} chunk request(s) from /assets/`,
    );
  });
}

/** The code position of `label` in the shown code, for a click. */
const labelInCode = (win: Page, label: string) =>
  win.evaluate<{ x: number; y: number } | null>(`(function () {
  var root = (Array.from(document.querySelectorAll("[data-editor-code]")).filter(function (e) { return e.offsetParent !== null; })[0] || document.querySelector("[data-editor-code]")).shadowRoot;
  var walker = document.createTreeWalker(root.querySelector(".cm-content"), NodeFilter.SHOW_TEXT), n;
  while ((n = walker.nextNode())) {
    var i = n.textContent.indexOf(${JSON.stringify(label)});
    if (i >= 0) { var r = document.createRange(); r.setStart(n, i + 1); r.setEnd(n, i + 2); var b = r.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }
  }
  return null;
})()`);

/** A link followed from code (⌘-click) and from rendered Markdown (a click), row D17. */
async function familyLinks(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, steps } = ctx;
  const opened = (rel: string) =>
    pollUntil(
      `${rel} active`,
      READ_BOUND,
      () => activeTab(win),
      (tab) => tab === rel,
    );
  const showGuide = async () => {
    await leftTab(win, "files");
    await win.locator('[data-tree-row="GUIDE.md"]').first().click();
    await opened("GUIDE.md");
  };
  await steps.step(at(ws, "a link followed from code (⌘-click)"), READ_BOUND, async () => {
    await showGuide();
    const since = Date.now();
    const point = (await pollUntil(
      "fam-py drawn in the code",
      READ_BOUND,
      () => labelInCode(win, "fam-py"),
      (found) => found !== null,
    )) as { x: number; y: number };
    await win.keyboard.down("Meta");
    await win.mouse.click(point.x, point.y);
    await win.keyboard.up("Meta");
    await answered(
      ctx,
      since,
      "the link's file read",
      READ_BOUND,
      (entry) => entry.method === "GET" && entry.path.includes("/file?path=big.py"),
    );
    await opened("big.py");
  });
  await steps.step(at(ws, "a link followed from rendered Markdown"), READ_BOUND, async () => {
    await showGuide();
    await win.locator('[data-editor-tab="GUIDE.md"]').first().click({ button: "right" });
    await win
      .locator("[data-context-menu]")
      .first()
      .waitFor({ state: "visible", timeout: READ_BOUND });
    await win.locator('[data-context-item="show rendered"]').first().click();
    await win.locator("[data-md-view]").first().waitFor({ state: "visible", timeout: READ_BOUND });
    const since = Date.now();
    await win.locator("[data-md-link]").first().click();
    await answered(
      ctx,
      since,
      "the link's file read",
      READ_BOUND,
      (entry) => entry.method === "GET" && entry.path.includes("/file?path=big.py"),
    );
    await opened("big.py");
  });
}

/** The two views the card names, reached through the window. The server reads every file whole
 *  (`workspace_read`: no size bound, no `too_large`), and the centre asks for Latin-1 text
 *  (`Centre.tsx:861`), so `text` is null only for no file: `LinesView` never mounts, and
 *  `BytesView` is handed the centre's buffer and issues no `/bytes` request. What the window does
 *  for a 3 MiB file the centre shows by its bytes is the whole-file read, which this step loads. */
async function familyBytes(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, net, steps } = ctx;
  const no = ctx.no ?? 1;
  await steps.step(
    at(ws, "big.bin shown by its bytes, scrolled to its end"),
    READ_BOUND * 2,
    async () => {
      const since = Date.now();
      await leftTab(win, "files");
      await win.locator('[data-tree-row="big.bin"]').first().click();
      await pollUntil(
        "big.bin active with its bytes view",
        READ_BOUND,
        () =>
          win.evaluate<{ tab: string | null; view: boolean }>(
            "({ tab: (function () { var t = document.querySelector('[data-editor-tab][data-active=\"1\"]'); return t ? t.getAttribute('data-editor-tab') : null; })(), view: !!document.querySelector('[data-bytes-view=\"big.bin\"]') })",
          ),
        (read) => read.tab === "big.bin" && read.view,
      );
      await win.evaluate(
        "(function () { var e = document.querySelector('[data-bytes-view]'); e.scrollTop = e.scrollHeight; })()",
      );
      await pollUntil(
        "the last rows of big.bin drawn with bytes",
        READ_BOUND,
        () =>
          win.evaluate<boolean>(
            "(function () { var v = document.querySelector('[data-bytes-view]'); var rows = Number(v.getAttribute('data-bytes-rows')); return Array.from(v.querySelectorAll('[data-bytes-row]')).some(function (e) { return Number(e.getAttribute('data-bytes-row')) >= rows - 3 && e.textContent !== '…'; }); })()",
          ),
        (drawn) => drawn,
      );
      const reads = (part: string) =>
        net.tracked.filter(
          (entry) => entry.win === no && entry.t0 >= since && entry.path.includes(part),
        ).length;
      const mounted = await win.evaluate<number>(
        "document.querySelectorAll('[data-lines-view]').length",
      );
      console.log(
        `  ${at(ws, "bytes view")}: requests from the window: /file ${reads("/file?path=big.bin")}, /bytes ${reads("/bytes")}, /lines ${reads("/lines")}; LinesView mounted ${mounted}`,
      );
    },
  );
}

/** Everything the card names that no round-1 step drives, in one editor, with the editor open. */
export async function exerciseFamilies(ctx: Ctx, ws: Workspace): Promise<void> {
  await familyReplace(ctx, ws);
  await familyFindAndOpen(ctx, ws);
  await familyGrammar(ctx, ws);
  await familyLinks(ctx, ws);
  await familyBytes(ctx, ws);
}

/** Edit a file in the editor, send a message from the pane, and the file is on disk before the
 *  turn's first envelope (`saveForSend`, row D05). `ws.session` must not be running a turn, so the
 *  message's POST answers when its turn parks. */
export async function saveBeforeSend(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, steps } = ctx;
  const no = ctx.no ?? 1;
  if (!(await steps.step(at(ws, "focus the pane"), READ_BOUND, () => focusPane(win, ws.pane))))
    return;
  if (
    !(await steps.step(at(ws, "open the editor"), READ_BOUND, () =>
      setEditor(win, true, READ_BOUND),
    ))
  )
    return;
  const shown = await steps.step(at(ws, "open note.txt"), READ_BOUND, () =>
    openTabNamed(win, "note.txt", "a workspace").catch((err: unknown) => {
      const state = `${ctx.net.streamsOpen(no).length} streams open, pending ${
        ctx.net
          .pendingNow(no)
          .map((entry) => `${entry.method} ${entry.path} ${Date.now() - entry.t0} ms`)
          .join(", ") || "none"
      }; the file on disk: ${readFileSync(join(ws.root, "note.txt"), "utf8").slice(0, 40)}`;
      throw new Error(`${(err as Error).message}; ${state}`);
    }),
  );
  if (shown) {
    await steps.step(
      at(ws, "an edit is on disk before the sent turn's first envelope"),
      REPLY_BOUND,
      async () => {
        const typed = `budget-${ws.label.replace(/ /g, "-")}-sent `;
        const before = (await paneState(win, ws.pane))?.envelopes ?? 0;
        const since = Date.now();
        await win.locator("[data-editor-code]").filter({ visible: true }).first().click();
        await win.keyboard.press("Meta+ArrowUp");
        await win.keyboard.type(typed);
        const bar = win.locator('[data-editor-area="bottom"] textarea[data-input-bar]').first();
        await bar.fill("hello again");
        await win.keyboard.press("Enter");
        await pollUntil(
          "the first envelope of the sent turn",
          REPLY_BOUND,
          () => paneState(win, ws.pane),
          (state) => (state?.envelopes ?? 0) > before,
        );
        const text = readFileSync(join(ws.root, "note.txt"), "utf8");
        if (!text.startsWith(typed))
          throw new Error(
            `the turn's first envelope arrived and note.txt on disk reads ${JSON.stringify(text.slice(0, 80))}`,
          );
        const mine = (entry: Tracked) =>
          entry.win === no &&
          entry.t0 >= since &&
          entry.path.includes(encodeURIComponent(ws.session));
        const put = ctx.net.tracked.find(
          (entry) =>
            mine(entry) && entry.method === "PUT" && entry.path.includes("/file?path=note.txt"),
        );
        const post = ctx.net.tracked.find((entry) => mine(entry) && isTurnPost(entry));
        if (!put || !post)
          throw new Error(
            `the sent turn's requests: PUT ${put ? "seen" : "missing"}, POST ${post ? "seen" : "missing"}`,
          );
        if (put.tEnd === null || put.tEnd > post.t0)
          throw new Error(
            `the turn's POST left at ${post.t0} before the save's PUT ended at ${String(put.tEnd)}`,
          );
      },
    );
  }
  await steps.step(at(ws, "leave the editor"), READ_BOUND, () => setEditor(win, false, READ_BOUND));
}

// ── workspaces, sessions, streaming panes
// ─────────────────────────────────────────────────────────

/** A workspace with the files `exercise` reads: a 100,000-line text file, a 3 MiB binary and a file
 * to save. */
export function editorWorkspace(tag: string): string {
  const { root } = bigWorkspace(tag);
  writeFileSync(join(root, "save_me.txt"), "save me, first line\nsecond line\n");
  writeFileSync(
    join(root, "big.txt"),
    Array.from(
      { length: BIG_TEXT_LINES },
      (_, index) =>
        `line ${String(index + 1).padStart(7, "0")} of the budget gate's large file, padded to a useful width\n`,
    ).join(""),
  );
  const bin = Buffer.alloc(BIG_BIN_BYTES);
  for (let index = 1; index < bin.length; index++) bin[index] = index % 251;
  writeFileSync(join(root, "big.bin"), bin);
  return root;
}

export function smallWorkspace(tag: string): string {
  const root = scratchDir(`budget-${tag}-`);
  writeFileSync(join(root, "note.txt"), "a workspace for a streaming pane\n");
  return root;
}

export interface Session {
  origin: string;
  post(path: string, body: unknown): Promise<Record<string, unknown>>;
  /** A GET from this process, outside the window: the answer's JSON (sprint 704: a gate that read
   * the daemon through the page's `fetch` reads it here). */
  get(path: string): Promise<Record<string, unknown>>;
}

/** The daemon at `origin` for a gate's own reads and writes: `library/daemon_client.ts` (sprint
 * 706), under the name sprint 704 gave it. */
export function sessionApi(origin: string): Session {
  return daemonAt(origin);
}

export async function createSession(
  api: Session,
  name: string,
  workspace: string,
  streaming: boolean,
): Promise<string> {
  const made = await api.post("/api/session", {
    driver: "deterministic",
    name,
    workspace,
    make_repository: false,
    ...(streaming ? { driver_params: { script: [["bash", [STREAM_COMMAND]]] } } : {}),
  });
  return made.session_id as string;
}

/** Who starts the streaming turns: `node` the gate's own process (a request outside the window's
 *  pool), `window` the pane's input bar, as a person does. */
export type TurnStart = "node" | "window";

/** Types `text` in pane `pane`'s input bar and sends it. */
export async function sendFromPane(win: Page, pane: number, text: string): Promise<void> {
  const bar = win.locator(`[data-pane="${pane}"] textarea[data-input-bar]`).first();
  try {
    await bar.waitFor({ state: "visible", timeout: READ_BOUND });
  } catch (err) {
    throw new Error(`${(err as Error).message.split("\n")[0]}; ${await barGeometry(win, pane)}`);
  }
  await bar.fill(text);
  await win.keyboard.press("Enter");
}

/** Where pane `pane` and its input bar are, as the page measures them: what a missed `sendFromPane`
 * names. */
const barGeometry = (win: Page, pane: number) =>
  win
    .evaluate<string>(
      `(function () {
  var box = function (e) { if (!e) return "absent"; var r = e.getBoundingClientRect(); return Math.round(r.left) + "," + Math.round(r.top) + " " + Math.round(r.width) + "x" + Math.round(r.height); };
  var p = document.querySelector('[data-pane="${pane}"]');
  var t = p && p.querySelector('textarea[data-input-bar]');
  var wrap = t && t.closest('[data-view]');
  return "window " + innerWidth + "x" + innerHeight + "; pane " + box(p) + "; input wrap " + box(wrap) + "; textarea " + box(t) + "; panes drawn " + document.querySelectorAll('[data-pane]').length;
})()`,
    )
    .catch((err: unknown) => `geometry unread: ${(err as Error).message.split("\n")[0]}`);

/** The session panes of one window, one stream each, then every session's turn running. `prefix`
 *  names the window in the steps ("w2 "); empty for a gate with one window. */
export async function startStreams(
  win: Page,
  api: Session,
  steps: Steps,
  sessions: string[],
  prefix: string,
  turns: TurnStart = "node",
): Promise<void> {
  for (let pane = 1; pane <= sessions.length; pane++) {
    if (pane > 1) await splitPane(win, pane);
    await startAttach(win, pane, sessions[pane - 1]);
    await steps.step(`${prefix}pane ${pane} stream attached`, ATTACH_BOUND, async () => {
      await pollUntil(
        `pane ${pane} connected`,
        ATTACH_BOUND,
        () => paneState(win, pane),
        (state) =>
          state?.sessionId === sessions[pane - 1] &&
          state.connection === String(PaneDrawnConnection.CONNECTED),
      );
    });
  }
  const before = await Promise.all(sessions.map((_, index) => paneState(win, index + 1)));
  if (turns === "node") {
    // POST /turn answers when the turn parks, which is after the five minutes the script runs: not
    // awaited.
    for (const id of sessions)
      void api.post(`/api/session/${id}/turn`, { text: "run the script" }).catch(() => undefined);
  } else {
    // From the window, as a person sends it: the input bar of the pane, so RunController.sendTurn
    // posts the turn and the request stays open until the turn parks.
    for (let pane = 1; pane <= sessions.length; pane++)
      await steps.step(`${prefix}pane ${pane} sends its message`, READ_BOUND, () =>
        sendFromPane(win, pane, "run the script"),
      );
  }
  for (let pane = 1; pane <= sessions.length; pane++) {
    await steps.step(
      `${prefix}pane ${pane} receives its streaming turn`,
      ATTACH_BOUND,
      async () => {
        await pollUntil(
          `pane ${pane} envelopes grow`,
          ATTACH_BOUND,
          () => paneState(win, pane),
          (state) => (state?.envelopes ?? 0) >= (before[pane - 1]?.envelopes ?? 0) + 5,
        );
      },
    );
  }
}

/** One more session in a new pane, `pane` of the window, takes a turn; its reply must stream in. */
export async function extraSession(
  win: Page,
  steps: Steps,
  session: string,
  pane: number,
  prefix: string,
): Promise<void> {
  await steps.step(`${prefix}the extra session's pane opens`, READ_BOUND, async () => {
    await splitPane(win, pane);
    await startAttach(win, pane, session);
    await pollUntil(
      "the extra pane bound",
      READ_BOUND,
      () => paneState(win, pane),
      (state) => state?.sessionId === session,
    );
  });
  await steps.step(`${prefix}the extra session's reply streams in`, REPLY_BOUND, async () => {
    const bar = win.locator(`[data-pane="${pane}"] textarea[data-input-bar]`).first();
    await bar.waitFor({ state: "visible", timeout: REPLY_BOUND });
    await bar.fill("hello");
    await win.keyboard.press("Enter");
    await pollUntil(
      "the reply parked",
      REPLY_BOUND,
      () => paneState(win, pane),
      (state) => !!state?.parkReason,
    );
  });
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

/** Sprints 713 to 716: the read group (`/file`, `/lines`, `/bytes`), the listing group (`/files`,
 *  `/files/list`, `/files/find`), the diff group (`/diff`, a whole read or one file's hunks) and
 *  the search group (GET and POST `/search`, POST `/search/replace`) are the service host's, not
 *  the daemon's. What the relay in front of the daemon's socket saw of them: the requests (none,
 *  when the editor's reads, listings and diffs went to the service host) and the session manifests
 *  the window host reads each workspace from (the control: the relay does see the daemon's
 *  requests). Returns the failures, one line each; empty when those routes stayed off the daemon.
 *  `expectedAtDaemon` names, in the gate's code and with its reason there, the requests a gate
 *  sends that the daemon is meant to answer (a path outside the workspace, which the service host
 *  refuses and the daemon answers with its 400). The writes are `writesNotAtDaemon`'s (sprint 717).
 */
export function readsNotAtDaemon(
  relay: DaemonWatch,
  expectedAtDaemon: (request: RelayRequest) => boolean = () => false,
): string[] {
  const moved = [
    ...relay.seen({
      method: "GET",
      path: /^\/api\/session\/[^/]+\/(file|lines|bytes|files|files\/list|files\/find|diff|search)$/,
    }),
    ...relay.seen({ method: "POST", path: /^\/api\/session\/[^/]+\/search(\/replace)?$/ }),
  ].filter((request) => !expectedAtDaemon(request));
  const manifests = relay.seen({ method: "GET", path: /^\/api\/session\/[^/]+$/ });
  const failed: string[] = [];
  if (moved.length > 0)
    failed.push(
      `the daemon was asked for ${moved.length} request(s) of the moved routes: ${moved
        .slice(0, 3)
        .map((request) => request.path)
        .join("; ")}`,
    );
  if (manifests.length === 0)
    failed.push(
      `control: the relay saw no session manifest, so it saw nothing of the daemon's requests (${relay.describe()})`,
    );
  return failed;
}

/** Sprint 717: a save (`PUT /api/session/<id>/file`) is the service host's, not the daemon's: it
 *  writes the file and asks the daemon, which owns the record, to put the edit on it (`POST
 *  /api/session/<id>/file/written`). What the relay in front of the daemon's socket saw: no PUT the
 *  daemon answered 200 (it wrote no file; a save it refused, with a 409 or a 400, reaches it and is
 *  not one), and, when the gate saves (`expectSaves`), the asks for the record (the control: the
 *  relay does see the daemon's requests, and the service host does ask it). `expectedAtDaemon`
 *  names, in the gate's code and with its reason there, a PUT the daemon is meant to write. Returns
 *  the failures, one line each. */
export function writesNotAtDaemon(
  relay: DaemonWatch,
  expectSaves = true,
  expectedAtDaemon: (request: RelayRequest) => boolean = () => false,
): string[] {
  const wrote = relay
    .seen({ method: "PUT", path: /^\/api\/session\/[^/]+\/file$/ })
    .filter((request) => request.status === 200 && !expectedAtDaemon(request));
  const asked = relay.seen({ method: "POST", path: /^\/api\/session\/[^/]+\/file\/written$/ });
  const failed: string[] = [];
  if (wrote.length > 0)
    failed.push(
      `the daemon wrote ${wrote.length} file(s) itself (PUT answered 200): ${wrote
        .slice(0, 3)
        .map((request) => request.path)
        .join("; ")}`,
    );
  if (expectSaves && asked.length === 0)
    failed.push(
      `control: the daemon was asked to put no edit on the record, so the service host saved nothing or the relay saw nothing (${relay.describe()})`,
    );
  return failed;
}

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
