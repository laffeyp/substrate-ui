// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// HISTORY's step back and forward (sprint 429; roadmap 2026-11-09-code-editor r10, E6; BLACKBOARD 2026-11-09,
// the undo boundary; frame 24a). A real repository; src/cart.ts at T0 is saved by hand three times (T1, T2,
// T3). With the buffer clean, Edit ▸ Undo steps HISTORY back and Redo forward. These agree:
//   truth  — the file on disk after each step is T2, T1, T0, then T1, T2, T3; the kernel record holds the
//            three saves (view "editor") and one FileWritten per step (view "history") with those texts;
//   DOM    — HISTORY keeps three rows and "opened" (a step adds no row); the lit row is the one the file's
//            text is (T3, T2, T1, then "opened" at T0); the footer reads "⌘Z steps back · ⌘⇧Z forward";
//            past the oldest and the newest a step goes nowhere and the file stays;
//   signals — UNDO_ROUTED undo→history ×3, undo→none, redo→history ×3, redo→none; no EDITOR_FILE_SAVED for a step.
// The three saves are made in the order a loaded machine produced by holding the answers to the page's re-reads of the file and its diff
// where they reach the page: on the window's port (`HOLD_SCRIPT`, sprint 713). The daemon's socket was the place until sprint 713 (a stub on
// lib/window_load.ts `watchDaemon`, sprint 704: since cards 681 to 691 the window host makes those requests, so the page route that held them
// never fired and the gate passed with nothing held); the service host now answers the file read, which the socket never sees, and each later
// stage-5 card moves another route there. The answer is made at once and delivered late, whoever makes it. A gate whose hold served no read
// of the file, or none of the diff, fails. Since sprint 715 the diff is the service host's too: a relay in front of the daemon's socket must have seen no
// `/file` or `/diff` request.
// SHAKEOUT_APP=<Substrate.app> runs the bundle.

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { EnvelopeKind } from "../../web/vocabulary/envelope_kinds.gen";
import { Signal, UndoRoutedDirection, UndoRoutedTo } from "../../web/vocabulary/signals.gen";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { settled, waitForApp } from "../library/window_reading";
import { windowRecords } from "../library/trace_reading";
import { readsNotAtDaemon, sessionApi, watchDaemon } from "./lib/window_load";

const REPO_ROOT = join(__dirname, "..", "..");
const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
const T0 = "export const a = 1;\nexport const b = 2;\n";
const menu = (app: ElectronApplication, id: string) => app.evaluate(({ Menu }, item) => { Menu.getApplicationMenu()?.getMenuItemById(item)?.click(); }, id);
async function until<T>(win: Page, what: string, read: () => Promise<T> | T, ok: (v: T) => boolean): Promise<T> {
  const deadline = Date.now() + 10_000;
  let v = await read();
  while (!ok(v) && Date.now() < deadline) { await settled(win); v = await read(); }
  if (!ok(v)) throw new Error(`${what}: ${JSON.stringify(v)}`);
  return v;
}
async function historyDrawn(win: Page): Promise<{ rows: string[]; lit: string | null; footer: string | null }> {
  return win.evaluate(`(() => { var rows = Array.from(document.querySelectorAll("[data-history-row]")); var lit = rows.filter(function (e) { return e.getAttribute("data-lit") === "1"; }); var f = document.querySelector("[data-history-footer]"); return { rows: rows.map(function (e) { return e.getAttribute("data-history-row"); }), lit: lit.length === 1 ? lit[0].getAttribute("data-history-row") : null, footer: f ? f.textContent : null }; })()`);
}

/** The hold, in the page. A `fetch` the window posts on its port is noted by its id; the answer's message is held when the request is a GET of the
 *  file or its diff for a path, and delivered when a save's reply has been delivered 10 ms before, or after a second. A save's own reply is delivered
 *  at once and lets the held answers go 10 ms later (sprint 438: after a save the page reads the file again; the answer to that read reaches the page
 *  after the next save's reply, before the next keys). Installed by the first `fetch` the port carries after the script runs. */
const HOLD_SCRIPT = `(function () {
  var holds = { file: 0, diff: 0, releases: [] };
  window.__holds = holds;
  var sent = new Map();
  var wrapped = new WeakSet();
  var post = MessagePort.prototype.postMessage;
  var route = function (info) { var m = /^\\/api\\/session\\/[^/]+\\/(file|diff)\\?(.*)$/.exec(info.path); return m && m[2].indexOf("path=") >= 0 ? m[1] : null; };
  function wrap(port) {
    wrapped.add(port);
    var handler = port.onmessage;
    if (typeof handler !== "function") return;
    port.onmessage = function (ev) {
      var m = ev.data;
      var info = m && m.ev === "response" && typeof m.id === "string" ? sent.get(m.id) : null;
      var kind = info ? route(info) : null;
      if (kind && info.method === "GET") {
        holds[kind] += 1;
        var done = false;
        var go = function () { if (!done) { done = true; handler.call(port, ev); } };
        holds.releases.push(go);
        setTimeout(go, 1000);
        return;
      }
      handler.call(port, ev);
      if (kind === "file" && info.method === "PUT") {
        var held = holds.releases;
        holds.releases = [];
        setTimeout(function () { held.forEach(function (go) { go(); }); }, 10);
      }
    };
  }
  MessagePort.prototype.postMessage = function (message) {
    try {
      if (message && message.op === "fetch" && typeof message.id === "string") {
        sent.set(message.id, { method: message.method, path: message.path });
        if (!wrapped.has(this)) wrap(this);
      }
    } catch (e) { /* the hold is a gate's aid */ }
    return post.apply(this, arguments);
  };
  return "installed";
})()`;

async function main(): Promise<void> {
  const packaged = !!process.env.SHAKEOUT_APP;
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*/, "").replace("T", "-");
  const shots = join(REPO_ROOT, "runs", "packaged", `sprint-429-${stamp}-${packaged ? "packaged" : "source"}`);
  mkdirSync(shots, { recursive: true });
  const repo = join(__dirname, ".scratch", "editor-history-" + process.pid);
  mkdirSync(join(repo, "src"), { recursive: true });
  git(repo, "init", "-q", "-b", "main"); git(repo, "config", "user.email", "gate@example.invalid"); git(repo, "config", "user.name", "gate");
  writeFileSync(join(repo, "src/cart.ts"), T0);
  git(repo, "add", "-A"); git(repo, "commit", "-q", "-m", "base");
  const launch = launchArgs();
  const relay = watchDaemon(launch, "editor_history");
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let status = 1;
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setContentSize(1512, 945); });
    await win.waitForFunction(() => window.innerWidth === 1512, undefined, { timeout: 10_000 });
    await bindPaneAsUser(win, "deterministic", { folder: repo });
    await win.locator("textarea[data-input-bar]").filter({ visible: true }).first().fill("hello");
    await win.keyboard.press("Enter");
    await win.waitForFunction(() => !!(window as unknown as { __vm?: { get(n: number): { snapshot(): { parkReason: unknown } } } }).__vm?.get(1)?.snapshot().parkReason, undefined, { timeout: 30_000 });
    const sid = await win.evaluate(() => (window as unknown as { __vm: { get(n: number): { snapshot(): { sessionId: string } } } }).__vm.get(1).snapshot().sessionId);
    const ws = await win.evaluate(() => (window as unknown as { __vm: { get(n: number): { snapshot(): { workspacePath: string } } } }).__vm.get(1).snapshot().workspacePath);
    const cart = join(ws, "src/cart.ts");
    const disk = () => readFileSync(cart, "utf8");
    await win.keyboard.press("Meta+Shift+E");
    await win.locator('[data-tree-row="src"]').first().click();
    await win.locator('[data-tree-row="src/cart.ts"]').first().click();

    // Three saves by hand, in the order a loaded machine produced (sprint 438; BLACKBOARD 2026-11-10): after a
    // save its FileWritten reaches the page, which reads the file again; the server answers that read at once,
    // but the answer reaches the page only 10 ms after the next save's reply, before the next keys. The stale
    // read must not put back the text and hash the newer save replaced. A last hold is let go after a second.
    // The hold is on the window's port (sprint 713, `HOLD_SCRIPT`): a read's answer is made at once and delivered when it is let go; a save's reply is delivered
    // at once and lets the held answers go 10 ms after it.
    const holdsInstalled = await win.evaluate<string>(HOLD_SCRIPT);
    if (holdsInstalled !== "installed") throw new Error(`the hold did not install: ${holdsInstalled}`);
    const fileWrittenOnPage = () => win.evaluate((kind) => ((window as unknown as { __vm: { get(n: number): { snapshot(): { rawEnvelopes?: { kind: string }[] } } } }).__vm.get(1).snapshot().rawEnvelopes ?? []).filter((e) => e.kind === kind).length, EnvelopeKind.FileWritten);
    const texts = [T0];
    for (const mark of ["A ", "B ", "C "]) {
      await win.locator("[data-editor-code] .cm-line").first().click();
      await win.keyboard.press("Meta+ArrowLeft");
      await win.keyboard.type(mark);
      await menu(app, "menu-save");
      const want = mark + texts[texts.length - 1];
      texts.push(want);
      await until(win, `the disk after saving ${mark.trim()}`, disk, (t) => t === want);
      await until(win, `the FileWritten of ${mark.trim()} on the page`, fileWrittenOnPage, (n) => n === texts.length - 1);
    }
    // A hold that served no read is not a witness of the race (Addendum A4, B4): the gate fails the step it serves.
    const held = await win.evaluate<{ file: number; diff: number }>("({ file: window.__holds.file, diff: window.__holds.diff })");
    if (held.file === 0 || held.diff === 0) throw new Error(`the hold served no read: ${held.file} re-read(s) of the file and ${held.diff} of its diff were held on the window's port`);
    const saved = await until(win, "HISTORY after three saves", () => historyDrawn(win), (h) => h.rows.length === 4 && h.lit === h.rows[0]);
    const [r3, r2, r1] = saved.rows;
    if (saved.footer !== "⌘Z steps back · ⌘⇧Z forward") throw new Error(`the footer reads ${JSON.stringify(saved.footer)}`);

    // Back three, then nowhere.
    const back: [string, string][] = [[texts[2], r2], [texts[1], r1], [texts[0], "opened"]];
    for (const [want, lit] of back) {
      await menu(app, "menu-undo");
      await until(win, "the disk after a step back", disk, (t) => t === want);
      const h = await until(win, "HISTORY after a step back", () => historyDrawn(win), (d) => d.lit === lit);
      if (h.rows.length !== 4) throw new Error(`a step added a row: ${JSON.stringify(h.rows)}`);
    }
    const shot = join(shots, "history-opened.png");
    await win.locator('[data-editor-area="right"]').first().screenshot({ path: shot });
    await menu(app, "menu-undo");
    await settled(win);
    if (disk() !== texts[0]) throw new Error("a step back past the opening text changed the file");
    // Forward three, then nowhere.
    const forward: [string, string][] = [[texts[1], r1], [texts[2], r2], [texts[3], r3]];
    for (const [want, lit] of forward) {
      await menu(app, "menu-redo");
      await until(win, "the disk after a step forward", disk, (t) => t === want);
      await until(win, "HISTORY after a step forward", () => historyDrawn(win), (d) => d.lit === lit && d.rows.length === 4);
    }
    await menu(app, "menu-redo");
    await settled(win);
    if (disk() !== texts[3]) throw new Error("a step forward past the newest changed the file");

    // The kernel record.
    const record = (await sessionApi(new URL(win.url()).origin).get(`/api/session/${encodeURIComponent(sid)}`)).record as string;
    await app.close();
    const atDaemon = readsNotAtDaemon(relay);
    if (atDaemon.length > 0) throw new Error(atDaemon.join("; "));
    const envs = readdirSync(record).filter((f) => f.startsWith("events-")).sort().flatMap((f) => readFileSync(join(record, f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { kind: string; payload: Record<string, unknown> }));
    const written = envs.filter((e) => e.kind === EnvelopeKind.FileWritten).map((e) => [String(e.payload.view), String(e.payload.new_text)]);
    const wantWritten = [
      ...[1, 2, 3].map((i) => ["editor", texts[i]]),
      ...[2, 1, 0, 1, 2, 3].map((i) => ["history", texts[i]]),
    ];
    if (JSON.stringify(written) !== JSON.stringify(wantWritten)) throw new Error(`the record's FileWritten: ${JSON.stringify(written)}`);
    const recs = windowRecords(launch);
    const routed = recs.filter((r) => r.name === String(Signal.UNDO_ROUTED)).map((r) => `${String(r.payload.direction)}→${String(r.payload.to)}`);
    const step = (direction: UndoRoutedDirection, to: UndoRoutedTo) => `${direction}→${to}`;
    const wantRouted = [
      step(UndoRoutedDirection.UNDO, UndoRoutedTo.HISTORY), step(UndoRoutedDirection.UNDO, UndoRoutedTo.HISTORY), step(UndoRoutedDirection.UNDO, UndoRoutedTo.HISTORY), step(UndoRoutedDirection.UNDO, UndoRoutedTo.NONE),
      step(UndoRoutedDirection.REDO, UndoRoutedTo.HISTORY), step(UndoRoutedDirection.REDO, UndoRoutedTo.HISTORY), step(UndoRoutedDirection.REDO, UndoRoutedTo.HISTORY), step(UndoRoutedDirection.REDO, UndoRoutedTo.NONE),
    ];
    if (JSON.stringify(routed) !== JSON.stringify(wantRouted)) throw new Error(`UNDO_ROUTED ${JSON.stringify(routed)}`);
    const saves = recs.filter((r) => r.name === String(Signal.EDITOR_FILE_SAVED)).length;
    if (saves !== 3) throw new Error(`EDITOR_FILE_SAVED ${saves}; a step is not a save`);
    const traces = join(launch.state, "electron", "logs", "traces");
    const boot = readdirSync(traces).sort().pop()!;
    const booted = readFileSync(join(traces, boot, "main.jsonl"), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { name: string; payload: Record<string, unknown> }).find((r) => r.name === String(Signal.APP_BOOTED))!.payload;
    if (packaged && booted.packaged !== true) throw new Error(`APP_BOOTED packaged ${String(booted.packaged)}`);
    console.log(`editor_history: ok — 3 saves; ⌘Z ×3 to T2, T1, T0 (opened lit), a 4th nowhere; ⌘⇧Z ×3 to T3, a 4th nowhere; the disk each time; 3 rows throughout; record: 3 editor + 6 history FileWritten; UNDO_ROUTED ${routed.join(", ")}; EDITOR_FILE_SAVED 3; packaged=${String(booted.packaged)}; screenshot ${shot}`);
    status = 0;
  } catch (e) {
    console.error(`editor_history: FAIL — ${(e as Error).message}`);
  } finally {
    await app.close().catch(() => undefined);
    relay.stop();
    launch.cleanup({ keep: status !== 0 });
    rmSync(repo, { recursive: true, force: true });
  }
  process.exit(status);
}

main();
