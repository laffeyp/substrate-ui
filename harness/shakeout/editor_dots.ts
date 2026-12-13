// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The files changed against main, as dots in the editor's tree (sprints 412 and 413; roadmap
// 2026-11-09-code-editor r6, R5), on a real git repository, read four ways.
//
// The gate makes a repository: main with src/cart.ts, src/menu.ts,
// docs/guide.md, README; a branch `fix` checked out with a commit that changes src/menu.ts. Pane 1
// is bound to it through the picker (the kernel gives the session a worktree on substrate/<name>),
// one message creates the session, ⌘⇧E opens the editor, a click opens src/. Then, as a session's
// tools would, the gate edits src/cart.ts and writes src/new.ts in the session's workspace; the
// server's watch stream tells the tree, which reads the diff again. At each step:
//   truth  — `git` in the session's workspace: the files changed since HEAD, the branch's last
//          commit (sprint 483), plus
//            untracked files not ignored;
//   DOM    — the file rows drawn with [data-tree-dot="1"], and (sprint 502) the folder rows with
//          [data-tree-dot="dir"]:
//            every drawn folder above a changed file;
//   pixels — the anchor's modified_dots, and the row bands holding the accent colour (#82a5c8);
// after close, the signals: the EDITOR_DRAWN whose proc_seq the anchor carries holds those fields,
// and each DIFF_READ names base head and the truth's file count. The tree's listings (sprint 714)
// and its diffs (sprint 715) are the service host's: main writes DIFF_READ (main.jsonl), and a
// relay in front of the daemon's socket must have seen no `/files` or `/diff` request. A plain
// folder, bound the same way, must give DIFF_READ base none and no dot.

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { settled, waitForApp } from "../library/window_reading";
import { buildKind, windowRecords, fileServiceRecords } from "../library/trace_reading";
import { watchDaemon } from "../library/daemon_relay";
import { readsNotAtDaemon } from "../library/service_host_route_checks";
import { Signal } from "../../web/vocabulary/signals.gen";
import { readPixels, type Pixels } from "../pixel/editor_anchor_reading";
import { commitAll, git, scratchRepository } from "../library/scratch_repository";
import { scratchDir } from "../library/scratch_folders";
import { runFolder } from "../library/run_folder";
import { setContentSize } from "../library/main_process_driving";

function makeRepo(): string {
  const root = scratchRepository("editor-dots-repo", {
    files: { "src/cart.ts": "a\n", "src/menu.ts": "m\n", "docs/guide.md": "g\n", README: "r\n" },
  });
  git(root, "checkout", "-q", "-b", "fix");
  writeFileSync(join(root, "src/menu.ts"), "m2\n");
  commitAll(root, "fix the menu");
  return root;
}

/** The files `git` says changed in `ws` since the branch's last commit (sprint 483), plus untracked
 *  files not ignored; src/menu.ts, committed on the branch, is not among them. */
function truth(ws: string): Set<string> {
  const out = new Set(
    git(ws, "diff", "--name-only", "--relative", "HEAD").split("\n").filter(Boolean),
  );
  for (const f of git(ws, "ls-files", "--others", "--exclude-standard").split("\n").filter(Boolean))
    out.add(f);
  return out;
}

async function size(app: ElectronApplication, win: Page): Promise<void> {
  await setContentSize(app);
  await win.waitForFunction(() => window.innerWidth === 1512, undefined, { timeout: 10_000 });
}

async function domDots(win: Page): Promise<string[]> {
  return win.evaluate(() =>
    Array.from(document.querySelectorAll('[data-tree-dot="1"]'))
      .map((d) => d.parentElement!.getAttribute("data-tree-row")!)
      .sort(),
  );
}

async function domDirDots(win: Page): Promise<string[]> {
  return win.evaluate(() =>
    Array.from(document.querySelectorAll('[data-tree-dot="dir"]'))
      .map((d) => d.parentElement!.getAttribute("data-tree-row")!)
      .sort(),
  );
}

/** Sprint 502: the drawn folders above the changed files (the workspace is the repository, so every
 * one). */
async function wantDirs(win: Page, files: string[]): Promise<string[]> {
  const drawn = new Set(
    await win.evaluate(() =>
      Array.from(document.querySelectorAll("[data-tree-row]")).map((e) =>
        e.getAttribute("data-tree-row")!,
      ),
    ),
  );
  const dirs = new Set(
    files.flatMap((f) =>
      f
        .split("/")
        .slice(0, -1)
        .map((_, n, a) => a.slice(0, n + 1).join("/")),
    ),
  );
  return [...dirs].filter((d) => drawn.has(d)).sort();
}

/** Wait until the DOM's dots and the anchor's count both equal `want` among the drawn rows; return
 * the reading. */
async function settle(win: Page, want: string[], file: string, what: string): Promise<Pixels> {
  const deadline = Date.now() + 20_000;
  let dom = await domDots(win);
  let dirs = await domDirDots(win);
  let wantD = await wantDirs(win, want);
  let px = await readPixels(win, file, await win.locator("[data-tree-row]").count());
  while (
    Date.now() < deadline &&
    !(
      JSON.stringify(dom) === JSON.stringify(want) &&
      JSON.stringify(dirs) === JSON.stringify(wantD) &&
      !("error" in px.anchor) &&
      px.anchor.modified_dots === want.length &&
      px.dotted === want.length + wantD.length
    )
  ) {
    await settled(win);
    dom = await domDots(win);
    dirs = await domDirDots(win);
    wantD = await wantDirs(win, want);
    px = await readPixels(win, file, await win.locator("[data-tree-row]").count());
  }
  if (JSON.stringify(dirs) !== JSON.stringify(wantD))
    throw new Error(
      `${what}: folder dots on ${JSON.stringify(dirs)}; the changed files lie under ${JSON.stringify(wantD)}`,
    );
  if (JSON.stringify(dom) !== JSON.stringify(want))
    throw new Error(
      `${what}: dots drawn on ${JSON.stringify(dom)}; git says ${JSON.stringify(want)}`,
    );
  if ("error" in px.anchor)
    throw new Error(`${what}: the pixel anchor does not decode: ${px.anchor.error}`);
  if (px.anchor.modified_dots !== want.length)
    throw new Error(
      `${what}: the pixels say ${px.anchor.modified_dots} dots; git says ${want.length}`,
    );
  if (px.dotted !== want.length + wantD.length)
    throw new Error(
      `${what}: ${px.dotted} row bands hold the accent dot on screen; ${want.length} files and ${wantD.length} folders should`,
    );
  return px;
}

async function run(
  name: string,
  folder: string,
  shots: string,
  act: (
    win: Page,
    ws: string,
  ) => Promise<{ readings: [string, Pixels, number][]; reads: number[] }>,
): Promise<string> {
  const launch = launchArgs();
  const relay = watchDaemon(launch, "editor_dots");
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await size(app, win);
    await bindPaneAsUser(win, "deterministic", { folder });
    await win.locator("textarea[data-input-bar]").filter({ visible: true }).first().fill("hello");
    await win.keyboard.press("Enter");
    await win.waitForFunction(
      () =>
        !!(
          window as unknown as {
            __vm?: { get(n: number): { snapshot(): { parkReason: unknown } } };
          }
        ).__vm
          ?.get(1)
          ?.snapshot().parkReason,
      undefined,
      { timeout: 30_000 },
    );
    const ws = await win.evaluate(
      () =>
        (
          window as unknown as {
            __vm: { get(n: number): { snapshot(): { workspacePath: string | null } } };
          }
        ).__vm
          .get(1)
          .snapshot().workspacePath ?? "",
    );
    if (!ws) throw new Error(`${name}: the session has no workspace path`);
    await win.keyboard.press("Meta+Shift+E");
    await win.locator("[data-editor-view]").first().waitFor({ state: "visible", timeout: 10_000 });
    const { readings, reads } = await act(win, ws);
    await app.close();
    const recs = windowRecords(launch);
    for (const [step, px] of readings) {
      const anchor = px.anchor;
      if ("error" in anchor) throw new Error(`${name}, ${step}: the pixel anchor does not decode`);
      const rec = recs.find((r) => r.proc_seq === anchor.seq);
      if (
        !rec ||
        rec.name !== "EDITOR_DRAWN" ||
        rec.payload.modified_dots !== anchor.modified_dots ||
        rec.payload.tree_rows !== anchor.tree_rows
      ) {
        throw new Error(
          `${name}, ${step}: the pixels carry seq ${anchor.seq} with ${anchor.modified_dots} dots; window-1.jsonl holds ${rec ? `${rec.name} ${JSON.stringify(rec.payload)}` : "nothing"}`,
        );
      }
    }
    const traces = join(launch.state, "electron", "logs", "traces");
    const boot = readdirSync(traces).sort().pop()!;
    const lines = (f: string) =>
      readFileSync(join(traces, boot, f), "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l) as { name: string; payload: Record<string, unknown> });
    const atDaemon = readsNotAtDaemon(relay);
    if (atDaemon.length > 0) throw new Error(`${name}: ${atDaemon.join("; ")}`);
    const diffs = fileServiceRecords(launch, [Signal.DIFF_READ]).map(
      (r) => `${String(r.payload.base)}:${String(r.payload.files)}`,
    );
    const booted = lines("main.jsonl").find((r) => r.name === "APP_BOOTED")!.payload;
    // Each truth the gate saw must appear among the server's reads, in order (the watch may read
    // more than once).
    let at = 0;
    for (const n of reads) {
      const i = diffs.indexOf(`head:${n}`, at);
      if (i < 0)
        throw new Error(
          `${name}: DIFF_READ ${JSON.stringify(diffs)} lacks ${n} files after read ${at}`,
        );
      at = i + 1;
    }
    launch.cleanup();
    return `${name} ok — ${readings.map(([s, p]) => `${s}: ${"error" in p.anchor ? "?" : p.anchor.modified_dots} dots (pixels seq ${"error" in p.anchor ? "?" : p.anchor.seq} = EDITOR_DRAWN; ${p.dotted} accent bands)`).join("; ")}; DIFF_READ ${diffs.join(" ")}; packaged=${String(booted.packaged)} vocabulary=${String(booted.vocab_version)}`;
  } catch (e) {
    await app.close().catch(() => undefined);
    launch.cleanup({ keep: true });
    throw e;
  } finally {
    relay.stop();
  }
}

async function main(): Promise<void> {
  const shots = runFolder("sprint-413", buildKind());
  // The plain folder lives outside every repository (a folder under this repository is inside its
  // work tree).
  const repo = makeRepo(),
    plain = scratchDir("editor-dots-plain-");
  writeFileSync(join(plain, "a.txt"), "a\n");
  let code = 1;
  try {
    console.log(
      "editor_dots: " +
        (await run("repo", repo, shots, async (win, ws) => {
          const readings: [string, Pixels, number][] = [];
          const reads: number[] = [];
          await win.locator('[data-tree-row="src"]').first().click();
          let want = Array.from(truth(ws)).sort();
          reads.push(want.length);
          readings.push([
            "src/ open",
            await settle(win, want, join(shots, "repo-0.png"), "src/ open"),
            want.length,
          ]);
          // As the session's tools would: an edit and a new file in the workspace.
          writeFileSync(join(ws, "src", "cart.ts"), "a, edited\n");
          writeFileSync(join(ws, "src", "new.ts"), "new\n");
          want = Array.from(truth(ws)).sort();
          reads.push(want.length);
          readings.push([
            "after an edit and a new file",
            await settle(win, want, join(shots, "repo-1.png"), "after an edit and a new file"),
            want.length,
          ]);
          return { readings, reads };
        })),
    );
    // The kernel makes a plain folder a repository with one commit of what it holds
    // (ensure_repository, K315), on git's default branch, main here: nothing has changed, so no
    // dot.
    console.log(
      "editor_dots: " +
        (await run("plain", plain, shots, async (win, ws) => {
          await win.locator('[data-tree-row="a.txt"]').first().waitFor({ timeout: 10_000 });
          if (git(ws, "rev-parse", "--abbrev-ref", "HEAD").trim() !== "main")
            throw new Error("plain: the kernel's repository is not on main");
          const want = Array.from(truth(ws)).sort();
          return {
            readings: [
              [
                "a plain folder",
                await settle(win, want, join(shots, "plain-0.png"), "a plain folder"),
                want.length,
              ],
            ],
            reads: [want.length],
          };
        })),
    );
    console.log(`editor_dots: ok — screenshots in ${shots}`);
    code = 0;
  } catch (e) {
    console.error(`editor_dots: FAIL — ${(e as Error).message}`);
  }
  process.exit(code);
}

main();
