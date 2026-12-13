// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright";
import { bigWorkspace } from "./code_fixture_workspace";
import { daemonOf } from "./daemon_client";
import { drawnActiveTab, drawnCodeText, drawnTreeRows } from "./editor_reading";
import { clickPane, paneState, setEditor } from "./pane_driving";
import { isTurnPost, type Network, type Tracked } from "./request_tracker";
import { pollUntil, READ_BOUND, sleep, type Steps } from "./step_verdicts";
import { REPLY_BOUND } from "./streaming_sessions";

export const WATCH_BOUND = 2_000;
export const BIG_TEXT_LINES = 100_000;
export const BIG_BIN_BYTES = 3 * 1024 * 1024;
export const BIG_TEXT_LAST = `line ${String(BIG_TEXT_LINES).padStart(7, "0")}`;

export const searchRows = (win: Page) =>
  win.evaluate<number>("document.querySelectorAll('[data-search-line]').length");

export async function openTabNamed(win: Page, rel: string, shows: string): Promise<void> {
  await pollUntil(
    `the tree row ${rel}`,
    READ_BOUND,
    () => drawnTreeRows(win),
    (rows) => rows.includes(rel),
  );
  await win.locator(`[data-tree-row="${rel}"]`).first().click();
  await pollUntil(
    `${rel} active with its text`,
    READ_BOUND,
    async () => {
      const code = await drawnCodeText(win);
      return {
        tab: await drawnActiveTab(win),
        shown: code.includes(shows),
        code: code.slice(0, 60),
      };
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

export const at = (ws: Workspace, what: string) => `${ws.label} ${what}`;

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
    () => drawnCodeText(win),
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
      () => drawnTreeRows(win),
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
  if (!(await steps.step(at(ws, "focus the pane"), READ_BOUND, () => clickPane(win, ws.pane))))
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
      () => drawnTreeRows(win),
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

/** Edit a file in the editor, send a message from the pane, and the file is on disk before the
 *  turn's first envelope (`saveForSend`, row D05). `ws.session` must not be running a turn, so the
 *  message's POST answers when its turn parks. */
export async function saveBeforeSend(ctx: Ctx, ws: Workspace): Promise<void> {
  const { win, steps } = ctx;
  const no = ctx.no ?? 1;
  if (!(await steps.step(at(ws, "focus the pane"), READ_BOUND, () => clickPane(win, ws.pane))))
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
