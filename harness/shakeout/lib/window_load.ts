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
import { type Signal } from "../../../web/vocabulary/signals.gen";
import { POOL_STATS_DIR_ENV } from "../../../electron/window_host/requests";
import { daemonAt } from "../../library/daemon_client";
import { backendPids } from "../../library/process_lookup";
import type { Launch } from "../../library/launch";
import { watchDaemon } from "../../library/daemon_relay";
import { type Tracked } from "../../library/request_tracker";
import { drawnActiveTab, drawnCodeText } from "../../library/editor_reading";
import { type Session } from "../../library/streaming_sessions";
import {
  at,
  openTabNamed,
  searchRows,
  type Ctx,
  type Workspace,
} from "../../library/editor_load_exercise";

export {
  editorWorkspace,
  exercise,
  saveBeforeSend,
  type Ctx,
  type Workspace,
} from "../../library/editor_load_exercise";

export {
  ATTACH_BOUND,
  createSession,
  extraSession,
  REPLY_BOUND,
  smallWorkspace,
  startStreams,
  type Session,
  type TurnStart,
} from "../../library/streaming_sessions";

export {
  clickPane as focusPane,
  paneCount,
  paneState,
  sendFromPane,
  setEditor,
  splitLargest,
  splitPane,
  startAttach,
} from "../../library/pane_driving";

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
import type { HangPlant } from "../../library/daemon_relay_contract";

export { watchDaemon } from "../../library/daemon_relay";
export { readsNotAtDaemon, writesNotAtDaemon } from "../../library/service_host_route_checks";
export type {
  DaemonWatch,
  HangPlant,
  RelayRequest,
  RequestMatch,
} from "../../library/daemon_relay_contract";

export const QUIT_BOUND = 3_000;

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

// ── what a person does in one pane's editor
// ───────────────────────────────────────────────────────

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
      () => drawnCodeText(win),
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
      () => drawnCodeText(win),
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
      () => drawnActiveTab(win),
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

// ── workspaces, sessions, streaming panes
// ─────────────────────────────────────────────────────────

/** The daemon at `origin` for a gate's own reads and writes: `library/daemon_client.ts` (sprint
 * 706), under the name sprint 704 gave it. */
export function sessionApi(origin: string): Session {
  return daemonAt(origin);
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
