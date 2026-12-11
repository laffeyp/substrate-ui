// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The page makes no `daemonFetch` request (sprint 690; connection-architecture refactor, stage 4).
//
// A CDP session on the window's page records every request Chromium starts (`Network.requestWillBeSent`) while the editor
// opens, lists and reads a file, saves it (PUT) and searches. In the Electron shell those requests run in the window host,
// over the window's port, so the page starts none of the daemon routes `daemonFetch` calls. Two controls keep the probe
// honest: a request the gate makes from the page (an image load; the shipped CSP refuses a `fetch` before Chromium starts it), which the session must record, and the work the
// requests did: the file's bytes on disk after the save, the search's result in the DOM and the tree's rows.
//
// Exit 0: the page started none of them and the work was done. Exit 1: it started one, or the work was not done, or a request is held
// (no answer at the end, or ended by its deadline: sprint 707, the tracker of lib/window_load.ts; `LOAD_PLANT_HANG=1` holds one route).
// Exit 2: the run itself failed. SHAKEOUT_APP=<Substrate.app> runs the bundle.

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { settled, waitForApp } from "../library/window_reading";
import { Network, heldRequests, plantHang } from "./lib/window_load";

const git = (cwd: string, ...args: string[]) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
const menu = (app: ElectronApplication, id: string) => app.evaluate(({ Menu }, item) => { Menu.getApplicationMenu()?.getMenuItemById(item)?.click(); }, id);

/** The routes `daemonFetch` calls: the editor's tree, file, diff, bytes, lines and search, the sign-in card's pty and status,
 *  and a session read by the deep link. */
const DAEMON_FETCH_ROUTES = /^\/api\/(session\/[^/?]+\/(file|files|files\/list|files\/find|diff|bytes|lines|search|search\/replace)(\?|$)|session\/[^/?]+$|cli\/)/;

interface Seen { method: string; path: string; type: string }

async function until<T>(win: Page, what: string, read: () => Promise<T> | T, ok: (v: T) => boolean): Promise<T> {
  const deadline = Date.now() + 15_000;
  let v = await read();
  while (!ok(v) && Date.now() < deadline) { await settled(win); v = await read(); }
  if (!ok(v)) throw new Error(`${what}: ${JSON.stringify(v)}`);
  return v;
}

const shownLines = (win: Page): Promise<string[]> => win.evaluate(`(() => { var r = document.querySelector("[data-editor-code]").shadowRoot; return r ? Array.from(r.querySelectorAll(".cm-line")).map(function (e) { return e.textContent; }) : []; })()`);

let failures = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
}

async function main(): Promise<number> {
  const repo = join(__dirname, ".scratch", "daemon-fetch-probe-" + process.pid);
  mkdirSync(join(repo, "src"), { recursive: true });
  git(repo, "init", "-q", "-b", "main"); git(repo, "config", "user.email", "gate@example.invalid"); git(repo, "config", "user.name", "gate");
  const base = Array.from({ length: 6 }, (_, i) => `export const line${i + 1} = ${i + 1};`).join("\n") + "\n";
  writeFileSync(join(repo, "src/cart.ts"), base);
  git(repo, "add", "-A"); git(repo, "commit", "-q", "-m", "base");
  const launch = launchArgs();
  const plant = plantHang(launch);
  const net = new Network();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await net.watchClient(win, 1); // before the page's own scripts run where they can
    await waitForApp(win);
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0].setContentSize(1512, 945); });
    await win.waitForFunction(() => window.innerWidth === 1512, undefined, { timeout: 10_000 });
    await bindPaneAsUser(win, "deterministic", { folder: repo });
    await win.locator("textarea[data-input-bar]").filter({ visible: true }).first().fill("hello");
    await win.keyboard.press("Enter");
    await win.waitForFunction(() => !!(window as unknown as { __vm?: { get(n: number): { snapshot(): { parkReason: unknown } } } }).__vm?.get(1)?.snapshot().parkReason, undefined, { timeout: 30_000 });
    const ws = await win.evaluate(() => (window as unknown as { __vm: { get(n: number): { snapshot(): { workspacePath: string } } } }).__vm.get(1).snapshot().workspacePath);
    const cart = join(ws, "src/cart.ts");

    // From here every request Chromium starts in the page is recorded.
    const cdp = await win.context().newCDPSession(win);
    const seen: Seen[] = [];
    cdp.on("Network.requestWillBeSent", (ev: { request: { url: string; method: string }; type?: string }) => {
      const url = new URL(ev.request.url);
      seen.push({ method: ev.request.method, path: url.pathname + url.search, type: ev.type ?? "" });
    });
    await cdp.send("Network.enable");

    await win.keyboard.press("Meta+Shift+E");                                     // the editor opens: tree lists
    await win.locator('[data-tree-row="src"]').first().click();                  // a folder read
    await win.locator('[data-tree-row="src/cart.ts"]').first().click();         // a file read, and its diff
    await until(win, "the file's lines", () => shownLines(win), (l) => l.length === 7);
    await win.locator("[data-editor-code] .cm-line", { hasText: "line2 = 2" }).first().click();
    await win.keyboard.type("// probe ");                                         // typed into the buffer
    await menu(app, "menu-save");                                                 // File > Save: a PUT
    // A click puts the caret at the end of the line it hit; the typed text lands there.
    const saved = base.replace("export const line2 = 2;", "export const line2 = 2;// probe ");
    await until(win, "the disk after the save", () => readFileSync(cart, "utf8"), (t) => t === saved);
    await win.locator('[data-editor-left-tab="search"]').first().click();        // a search
    const box = win.locator('[data-search-input="query"]').first();
    await box.waitFor({ state: "visible", timeout: 10_000 });
    await box.fill("line4");
    await until(win, "the search result", () => win.evaluate<boolean>(`!!document.querySelector('[data-search-line^="src/cart.ts:"]')`), (found) => found);
    await settled(win);

    const mine = seen.filter((entry) => DAEMON_FETCH_ROUTES.test(entry.path.split("#")[0]));
    check("the page started no daemonFetch request while the editor opened, listed, read, saved and searched", mine.length === 0,
      mine.length === 0 ? `${seen.length} requests seen in all` : mine.map((entry) => `${entry.method} ${entry.path} (${entry.type})`).join("; "));
    check("the work was done: the file is saved on disk, the search listed it, the tree showed it", readFileSync(cart, "utf8") === saved);

    // Control: a request the page does start is seen by the session. A `fetch` cannot be it (sprint 707): the shipped CSP's `connect-src 'none'`
    // refuses it before Chromium starts a request, so the session records none; an image load of the same path is allowed (`img-src 'self'`)
    // and Chromium starts it.
    await win.evaluate("(function () { var image = new Image(); image.src = '/api/bundles'; })()");
    await until(win, "the control request", () => seen.some((entry) => entry.path === "/api/bundles"), (found) => found);
    check("control: a page image load of /api/bundles is recorded by the session, so the probe can see requests", seen.some((entry) => entry.path === "/api/bundles"));
    console.log(`probe: ${seen.length} requests seen: ${[...new Set(seen.map((entry) => `${entry.method} ${entry.path.replace(/\/api\/session\/[^/]+/, "/api/session/<id>").split("?")[0]}`))].join("; ")}`);
    const held = await heldRequests("daemon_fetch_probe", net, [1], plant);
    check("no request is held: none without an answer at the end, none ended by its deadline", held.length === 0, held.join("; "));
  } finally {
    await app.close().catch(() => undefined);
    plant?.stop();
    rmSync(repo, { recursive: true, force: true });
  }
  console.log(failures === 0 ? "daemon_fetch_probe: ok" : `daemon_fetch_probe: ${failures} check(s) FAILED`);
  return failures === 0 ? 0 : 1;
}

main().then((code) => process.exit(code)).catch((err: unknown) => {
  console.error(`daemon_fetch_probe: FAIL (no verdict) — ${err instanceof Error ? err.stack ?? err.message : String(err)}`);
  process.exit(2);
});
