// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright";
import { drawnActiveTab, drawnCodeText } from "./editor_reading";
import { at, openTabNamed, searchRows, type Ctx, type Workspace } from "./editor_load_exercise";
import type { Tracked } from "./request_tracker";
import { pollUntil, READ_BOUND, sleep } from "./step_verdicts";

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
 *  (`EditorCentre.tsx:861`), so `text` is null only for no file: `LinesView` never mounts, and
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
