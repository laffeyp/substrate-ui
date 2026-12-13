// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The page opens no EventSource (sprint 691; connection-architecture refactor, stage 4; inventory
// rows E01, E02, E03).
//
// A CDP session on the window's page records every request Chromium starts
// (`Network.requestWillBeSent`, with its resource type) and every server-sent message Chromium
// receives (`Network.eventSourceMessageReceived`) from the launch's first pane to its last step. In
// the Electron shell `daemonEvents` runs its streams in the window host
// (web/transport/daemon_requests.ts, window_link.ts), so the page starts none: no request of type
// `EventSource`, none to a watch or pty-stream route, and no message received by one. What the page
// did with the streams is proved by what it drew, so the probe cannot pass by the streams being
// absent:
//   - the sign-in card (E03): a stand-in `codex` (tests/fixtures/fake_cli.py, as
//     harness/shakeout/signin_load.ts uses it) is picked in pane 1; the card draws, its pty stream
//     delivers the prompt, twenty typed bytes echo (each echo timed from its keydown), Enter ends
//     the child and the card shows the exit (`retry`);
//   - the tree's watch (E01): the editor opens on pane 2's workspace; a file written there from
//     outside appears as a row, which only the watch's change event causes (nothing else re-reads
//     the tree), and the time from the write to the row is reported;
//   - the search tab's watch (E02): a search for a word no file holds finds nothing; a file written
//     with the word is found, which only the second watch's change event causes.
// A control keeps the probe honest: the gate itself makes `new EventSource` from the page, and the
// session must record it.
//
// Exit 0: the page opened no EventSource and every piece of work was done. Exit 1: it opened one,
// or a piece of work was not done, or a request is held (no answer at the end, or ended by its
// deadline: sprint 707, the tracker of library/request_tracker.ts; `LOAD_PLANT_HANG=1` holds one
// route). Exit 2: the run itself failed. SHAKEOUT_APP=<Substrate.app> runs the bundle.

import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type Page } from "playwright";
import { launchArgs } from "../library/launch";
import { settled, untilSettled, waitForApp } from "../library/window_reading";
import { scratchDir } from "../library/scratch_folders";
import { daemonAt } from "../library/daemon_client";
import { watchDaemon } from "../library/daemon_relay";
import type { DaemonWatch, HangPlant } from "../library/daemon_relay_contract";
import { clickPane, paneState, splitPane, startAttach } from "../library/pane_driving";
import { Network, heldRequests } from "../library/request_tracker";
import { createSession } from "../library/streaming_sessions";
import { scratchRepository } from "../library/scratch_repository";
import { setContentSize } from "../library/main_process_driving";

const REPO_ROOT = join(__dirname, "..", "..");
const CLI = "codex";
const TYPED = "abcdefghijklmnopqrst";
const PROMPT = "Enter code: ";
const BOUND = 5_000;

/** Stops the planted relay when there is one (a function of its own: `main` is at the complexity
 * bound). */
const stopPlant = (plant: HangPlant | null): void => {
  plant?.stop();
};
/** The daemon relay, holding LOAD_PLANT_HANG's route when it is set. */
const planted = (launch: Parameters<typeof watchDaemon>[0]): HangPlant | DaemonWatch =>
  watchDaemon(launch, "daemon_events_probe");
/** The relay's record of the daemon's side, when the plant is a relay. */
const relayOf = (plant: HangPlant | DaemonWatch): DaemonWatch | null =>
  "seen" in plant ? plant : null;

let failures = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` — ${detail}` : ""}`);
}

/** The stand-in `codex`: card 653's scripted child behind a wrapper (it prints `Enter code: `,
 * reads a line, prints it, exits 0). */
function standIn(): string {
  const bin = scratchDir("events-bin-");
  const python = spawnSync("/bin/sh", ["-c", "command -v python3"], {
    encoding: "utf8",
  }).stdout.trim();
  if (!python) throw new Error("no python3 on PATH for the scripted CLI");
  const script = join(REPO_ROOT, "tests", "fixtures", "fake_cli.py");
  if (!existsSync(script)) throw new Error(`the scripted child ${script} is missing`);
  writeFileSync(
    join(bin, CLI),
    [
      "#!/bin/sh",
      `if [ "$1" = login ] && [ "$2" = status ]; then echo "Not logged in"; exit 1; fi`,
      `if [ "$1" = login ]; then exec '${python}' '${script}' echo; fi`,
      `echo "daemon_events_probe stand-in: unsupported: $*" >&2`,
      "exit 2",
      "",
    ].join("\n"),
  );
  chmodSync(join(bin, CLI), 0o755);
  return bin;
}

/** The element's own click handler, dispatched in the page (a resize gutter can lie over a row in a
 * narrow pane). */
const domClick = (win: Page, selector: string) =>
  win
    .locator(selector)
    .first()
    .evaluate((element) => {
      (element as HTMLElement).click();
    });

/** In an unbound pane: the sandbox row, the CLI's row, then guidance, length and tone (the picks
 * bind the pane). */
async function pickCli(win: Page, pane: number): Promise<void> {
  const inPane = (selector: string) => `[data-pane="${pane}"] ${selector}`;
  await win.locator(inPane(`[data-ws-input="${pane}"]`)).click();
  await win.keyboard.press("Enter");
  await win
    .locator(inPane('[data-model-half][data-armed="1"]'))
    .first()
    .waitFor({ state: "visible" });
  const row = win.locator(inPane(`[data-model-row="${CLI}"] > span`)).first();
  if (!(await row.isVisible())) await domClick(win, inPane('[data-model-row="cli agents"] > span'));
  await row.waitFor({ state: "visible" });
  await domClick(win, inPane(`[data-model-row="${CLI}"] > span`));
  await domClick(win, inPane('[data-guidance-row="auto"]'));
  await domClick(win, inPane('[data-length-row="normal"]'));
  await domClick(win, inPane('[data-tone-row="neutral"]'));
}

/** The sign-in card in `pane`: its text, whether it shows the exit (`retry`), or null while there
 * is none. */
const readCard = (win: Page, pane: number) =>
  win.evaluate<{ text: string; exited: boolean } | null>(`(function () {
  var root = document.querySelector('[data-pane="${pane}"]');
  if (!root) return null;
  var span = Array.prototype.slice.call(root.querySelectorAll('span')).filter(function (s) { return s.textContent === 'login inside substrate'; })[0];
  var card = span && span.parentElement && span.parentElement.parentElement;
  if (!card) return null;
  card.setAttribute('data-events-probe-card', '1');
  return { text: card.textContent || '', exited: Array.prototype.slice.call(card.querySelectorAll('button')).some(function (b) { return b.textContent === 'retry'; }) };
})()`);

/** Starts timing in the page: each keydown, and the moment the card's text first holds the prompt
 * and the typed prefix of each length. */
const watchEchoes = (win: Page) =>
  win.evaluate(`(function () {
  var typed = ${JSON.stringify(TYPED)}, prompt = ${JSON.stringify(PROMPT)};
  var rec = window.__echoes = { keys: [], echo: [] };
  var card = document.querySelector('[data-events-probe-card="1"]');
  new MutationObserver(function () {
    var text = card.textContent || '', now = performance.now();
    while (rec.echo.length < typed.length && text.indexOf(prompt + typed.slice(0, rec.echo.length + 1)) >= 0) rec.echo.push(now);
  }).observe(card, { childList: true, subtree: true, characterData: true });
  document.addEventListener('keydown', function (ev) { if (ev.key.length === 1) rec.keys.push(performance.now()); }, true);
})()`);

/** Each typed byte's echo, in ms from its keydown (null for one that never echoed). */
const echoDelays = (win: Page) =>
  win.evaluate<Array<number | null>>(`(function () {
  var rec = window.__echoes;
  return rec.keys.map(function (at, i) { return rec.echo[i] === undefined ? null : Math.round(rec.echo[i] - at); });
})()`);

const shownRows = (win: Page): Promise<string[]> =>
  win.evaluate(
    `Array.from(document.querySelectorAll("[data-tree-row]")).map(function (e) { return e.getAttribute("data-tree-row"); })`,
  );

/** Sprint 712: the watch is the service host's. The editor's two watches (tree and search tab) ran,
 *  and the daemon, which still has the route until stage 9, was asked for neither; it was asked for
 *  the session's manifest, which names the workspace the service host watches. */
function checkWatchesNotAtDaemon(plant: HangPlant | DaemonWatch): void {
  const relay = relayOf(plant);
  const watchesAtDaemon = relay?.seen({ path: /^\/api\/session\/[^/]+\/files\/watch$/ }) ?? [];
  const manifestsAtDaemon = relay?.seen({ method: "GET", path: /^\/api\/session\/[^/]+$/ }) ?? [];
  check(
    "the daemon was asked for no files/watch: the editor's tree and search watches ran in the service host",
    relay !== null && watchesAtDaemon.length === 0,
    `${watchesAtDaemon.length} watch request(s) at the daemon's socket`,
  );
  check(
    "control: the relay sees the daemon's requests, the session manifests among them (the window host reads the workspace from one)",
    manifestsAtDaemon.length > 0,
    `${manifestsAtDaemon.length} manifest request(s)`,
  );
}

interface Seen {
  method: string;
  url: string;
  type: string;
}

async function main(): Promise<number> {
  const repo = scratchRepository("daemon-events-probe", {
    files: {
      "src/cart.ts": "export const line1 = 1;\n",
    },
  });

  const launch = launchArgs();
  launch.options.env.PATH = `${standIn()}:${process.env.PATH ?? ""}`;
  launch.options.env.SHELL = "/usr/bin/true";
  launch.options.env.SUBSTRATE_CLI_ADAPTERS = CLI;
  // The relay in front of the daemon's socket (sprint 712): it records every request the hosts send
  // the daemon, so the probe can say that none was a watch.
  const plant = planted(launch);
  const net = new Network();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await net.watchClient(win, 1); // before the page's own scripts run where they can
    await waitForApp(win);
    await setContentSize(app);
    await win.waitForFunction(() => window.innerWidth === 1512, undefined, { timeout: 10_000 });

    // Every request and every server-sent message the page's network sees, from here to the end.
    const cdp = await win.context().newCDPSession(win);
    const seen: Seen[] = [];
    let messages = 0;
    cdp.on(
      "Network.requestWillBeSent",
      (ev: { request: { url: string; method: string }; type?: string }) => {
        seen.push({ method: ev.request.method, url: ev.request.url, type: ev.type ?? "" });
      },
    );
    cdp.on("Network.eventSourceMessageReceived", () => {
      messages += 1;
    });
    await cdp.send("Network.enable");

    // Pane 1 stays unbound for the sign-in card; pane 2 is attached to a session whose workspace is
    // the repo, for the editor.
    const origin = new URL(win.url()).origin;
    const sessionId = await createSession(daemonAt(origin), "events-probe", repo, false);
    await splitPane(win, 2);
    await startAttach(win, 2, sessionId);
    await untilSettled(
      win,
      "pane 2 attached",
      () => paneState(win, 2),
      (state) => state?.sessionId === sessionId && state.workspacePath !== null,
    );
    const ws = repo;
    await untilSettled(
      win,
      "pane 1's roster lists the CLI",
      () =>
        win.evaluate<boolean>(
          `(function () { var c = window.__vm.get(1); return !!c && (c.snapshot().driverGroups || []).some(function (g) { return g.entries.indexOf(${JSON.stringify(CLI)}) >= 0; }); })()`,
        ),
      (ok) => ok,
    );

    // E03: the sign-in card. Its pty stream runs in the host; the card draws what arrives.
    await pickCli(win, 1);
    const prompted = await untilSettled(
      win,
      "the card's prompt",
      () => readCard(win, 1),
      (card) => card !== null && card.text.includes(PROMPT),
      BOUND,
    );
    check(
      "E03: the sign-in card drew and its pty stream delivered the prompt",
      prompted !== null && prompted.text.includes(PROMPT),
    );
    await win.locator('[data-events-probe-card="1"]').evaluate((card) => {
      (card as HTMLElement).focus();
    });
    await watchEchoes(win);
    await win.keyboard.type(TYPED, { delay: 30 });
    const echoed = await untilSettled(
      win,
      "the typed bytes echoed",
      () => readCard(win, 1),
      (card) => card !== null && card.text.includes(PROMPT + TYPED),
      BOUND,
    );
    const delays = await echoDelays(win);
    check(
      "E03: twenty typed bytes echoed through the stream, each within 2 s of its keydown",
      echoed !== null &&
        echoed.text.includes(PROMPT + TYPED) &&
        delays.length === TYPED.length &&
        delays.every((ms) => ms !== null && ms <= 2_000),
      `echo delay per keystroke, ms from keydown: ${delays.map((ms, index) => `${TYPED[index]}=${String(ms)}`).join(" ")}`,
    );
    const enterAt = Date.now();
    await win.keyboard.press("Enter");
    const exited = await untilSettled(
      win,
      "the card's exit",
      () => readCard(win, 1),
      (card) => card !== null && card.exited,
      BOUND,
    );
    check(
      "E03: the child's exit event closed the card's stream and the card shows the exit",
      exited !== null && exited.exited,
      `${Date.now() - enterAt} ms from Enter`,
    );

    // E01 and E02: the editor on pane 2's workspace.
    await clickPane(win, 2);
    await win.keyboard.press("Meta+Shift+E");
    await untilSettled(
      win,
      "the tree's rows",
      () => shownRows(win),
      (rows) => rows.includes("src"),
    );
    await win.locator('[data-editor-left-tab="search"]').first().click();
    const box = win.locator('[data-search-input="query"]').first();
    await box.waitFor({ state: "visible", timeout: 10_000 });
    await box.fill("needleword");
    await settled(win);
    await win.locator('[data-editor-left-tab="files"]').first().click();
    await untilSettled(
      win,
      "the tree is back",
      () => shownRows(win),
      (rows) => rows.includes("src"),
    );
    const hasHit = () =>
      win.evaluate<boolean>(`!!document.querySelector('[data-search-line^="fresh.txt:"]')`);
    check("E02: before the write the search finds nothing", !(await hasHit()));
    const wroteAt = Date.now();
    writeFileSync(join(ws, "fresh.txt"), "a line holding needleword here\n");
    const rows = await untilSettled(
      win,
      "the new file's row",
      () => shownRows(win),
      (r) => r.includes("fresh.txt"),
      BOUND,
    );
    check(
      "E01: the tree showed a file written from outside, which only the watch's change event refreshes",
      rows.includes("fresh.txt"),
      `${Date.now() - wroteAt} ms from the write to the row`,
    );
    await win.locator('[data-editor-left-tab="search"]').first().click();
    await untilSettled(
      win,
      "the search found the file",
      () => hasHit(),
      (found) => found,
      BOUND,
    );
    check(
      "E02: the search tab re-ran when the watch reported the change and found the new file",
      await hasHit(),
      `${Date.now() - wroteAt} ms from the write`,
    );
    await settled(win);

    // The verdict: no EventSource opened by the page, in any form.
    const eventSources = seen.filter((entry) => entry.type === "EventSource");
    const streamRoutes = seen.filter((entry) =>
      /\/files\/watch(\?|$)|\/pty\/stream\//.test(new URL(entry.url).pathname),
    );
    check(
      "the page opened no EventSource: no request of that type from the first pane to the last step",
      eventSources.length === 0,
      eventSources.length === 0
        ? `${seen.length} requests seen in all`
        : eventSources.map((entry) => `${entry.method} ${entry.url}`).join("; "),
    );
    check(
      "the page requested no watch or pty-stream route",
      streamRoutes.length === 0,
      streamRoutes.map((entry) => entry.url).join("; "),
    );
    check(
      "the page received no server-sent message through Chromium",
      messages === 0,
      `${messages} message(s)`,
    );

    // Control: an EventSource the page does open is recorded by the session.
    const before = seen.length;
    await win.evaluate(
      "(function () { var es = new EventSource('/api/bundles'); es.onerror = function () { es.close(); }; })()",
    );
    await untilSettled(
      win,
      "the control request",
      () => seen.length > before && seen.some((entry) => entry.type === "EventSource"),
      (found) => found,
    );
    check(
      "control: an EventSource the gate makes from the page is recorded by the session, so the probe can see one",
      seen.some(
        (entry) => entry.type === "EventSource" && new URL(entry.url).pathname === "/api/bundles",
      ),
    );
    console.log(
      `probe: ${seen.length} requests seen: ${[...new Set(seen.map((entry) => `${entry.method} ${new URL(entry.url).pathname.replace(/\/api\/session\/[^/]+/, "/api/session/<id>")} (${entry.type})`))].join("; ")}`,
    );
    checkWatchesNotAtDaemon(plant);
    const held = await heldRequests("daemon_events_probe", net, [1], plant);
    check(
      "no request is held: none without an answer at the end, none ended by its deadline",
      held.length === 0,
      held.join("; "),
    );
  } finally {
    await app.close().catch(() => undefined);
    stopPlant(plant);
    launch.cleanup();
  }
  console.log(
    failures === 0 ? "daemon_events_probe: ok" : `daemon_events_probe: ${failures} check(s) FAILED`,
  );
  return failures === 0 ? 0 : 1;
}

main()
  .then((code) => process.exit(code))
  .catch((err: unknown) => {
    console.error(
      `daemon_events_probe: FAIL (no verdict) — ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
    );
    process.exit(2);
  });
