// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A session whose record has one byte changed in the middle of its open segment. Three turns on the
// deterministic driver, an edit typed into src/cart.ts, the byte changed on disk, then:
//   a save from the editor: refused, the file on disk unchanged, the text kept in the editor, and
//   the editor says why;
//   a turn typed into the prompt: refused, as a warning row that names the place by its seq;
//   an end: refused, the pane keeps its session, a warning row says why, the session reads
//   interrupted, and the server writes SESSION_ENDED with the outcome torn;
//   the record's bytes are the same after all three, and a delete still works.
// SHAKEOUT_APP=<Substrate.app> runs the bundle. The app gets a scratch SUBSTRATE_HOME and HOME; uv
// keeps its own cache, which is a build input.

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { chooseKeyLayout } from "../library/pane_driving";
import { launchArgs } from "../library/launch";
import { daemonOf, type Daemon } from "../library/daemon_client";
import { scratchDir } from "../library/scratch_folders";
import { scratchRepository } from "../library/scratch_repository";
import { runFolder } from "../library/run_folder";
import { buildKind } from "../library/trace_reading";
import { clickMenuItem, setContentSize } from "../library/main_process_driving";
import { unsavedBuffers, untilSettled, waitForApp } from "../library/window_reading";

type Pane = {
  snapshot(): {
    sessionId: string | null;
    workspacePath: string;
    transcript: { role: string; text: string }[];
  };
  attach: { endSession(reason: string): Promise<void> };
};
type Damaged = { file: string; place: number; before: Buffer };

const BASE =
  Array.from({ length: 6 }, (_, index) => `export const line${index + 1} = ${index + 1};`).join(
    "\n",
  ) + "\n";
const TYPED = "// a export const line2 = 2;";
const DAMAGE = "This session's record is damaged at seq";

function snapshot(win: Page) {
  return win.evaluate(() =>
    (window as unknown as { __vm: { get(pane: number): Pane } }).__vm.get(1).snapshot(),
  );
}

async function rowsOf(win: Page): Promise<string[]> {
  return (await snapshot(win)).transcript.map((row) => `${row.role}:${row.text}`);
}

async function sendTurn(win: Page, text: string): Promise<void> {
  const prompt = win.locator("textarea[data-input-bar]").filter({ visible: true }).first();
  await prompt.fill(text);
  await win.keyboard.press("Enter");
}

function codeLines(win: Page): Promise<string[]> {
  return win.evaluate(
    `(() => { var root = document.querySelector("[data-editor-code]").shadowRoot; return root ? Array.from(root.querySelectorAll(".cm-line")).map(function (line) { return line.textContent; }) : []; })()`,
  );
}

function damage(recordFolder: string): Damaged {
  const hot = readdirSync(recordFolder).filter((name) => name.endsWith(".open.jsonl"))[0];
  const file = join(recordFolder, hot);
  const lines = readFileSync(file).toString("latin1").split("\n");
  const place = (lines.length - 1) >> 1;
  const bytes = Buffer.from(lines[place], "latin1");
  bytes[bytes.length >> 1] ^= 1;
  lines[place] = bytes.toString("latin1");
  writeFileSync(file, Buffer.from(lines.join("\n"), "latin1"));
  return { file, place, before: readFileSync(file) };
}

function fail(message: string): never {
  throw new Error(message);
}

async function threeTurns(win: Page): Promise<string> {
  const texts = ["one", "two", "three"];
  for (const [index, text] of texts.entries()) {
    await sendTurn(win, text);
    await untilSettled(
      win,
      `turn "${text}" parked`,
      () => rowsOf(win),
      (rows) => rows.filter((row) => row.startsWith("park:")).length === index + 1,
      30_000,
    );
  }
  return (await snapshot(win)).sessionId ?? fail("the pane has no session");
}

async function typeIntoTheFile(win: Page): Promise<void> {
  await win.keyboard.press("Meta+Shift+E");
  await win.locator('[data-tree-row="src"]').first().click();
  await win.locator('[data-tree-row="src/cart.ts"]').first().click();
  await untilSettled(
    win,
    "the file's lines",
    () => codeLines(win),
    (lines) => lines.length === 7,
    10_000,
  );
  await chooseKeyLayout(win, "vim");
  await win.locator("[data-editor-code] .cm-line", { hasText: "line2 = 2" }).first().click();
  await win.keyboard.type("0i// a ");
  await win.keyboard.press("Escape");
}

async function checkTheSave(win: Page, app: ElectronApplication, cart: string, place: number) {
  await clickMenuItem(app, "menu-save");
  await win.locator("[data-save-refused]").first().waitFor({ timeout: 10_000 });
  await win.screenshot({ path: join(runFolder("sprint-233", buildKind()), "save-refused.png") });
  const banner = (await win.locator("[data-save-refused]").first().textContent()) ?? "";
  if (!banner.includes(`damaged at seq ${place}.`)) fail(`the editor says: ${banner}`);
  if (!banner.includes("stays in the editor")) fail(`the editor does not say: ${banner}`);
  if (readFileSync(cart, "utf8") !== BASE) fail("a refused save wrote the file");
  if (!(await codeLines(win)).includes(TYPED)) fail("the editor lost the text");
  const unsaved = JSON.stringify(await unsavedBuffers(win));
  if (unsaved !== JSON.stringify(["src/cart.ts"])) fail(`the unsaved buffers: ${unsaved}`);
}

async function checkTheTurn(win: Page, place: number): Promise<void> {
  await sendTurn(win, "four");
  const rows = await untilSettled(
    win,
    "the turn's refusal",
    () => rowsOf(win),
    (all) => all.some((row) => row.startsWith("warning:turn refused: ")),
    15_000,
  );
  const wants = [
    `warning:not saved before sending: ${DAMAGE} ${place}.`,
    `warning:turn refused: ${DAMAGE} ${place}.`,
  ];
  for (const want of wants)
    if (!rows.some((row) => row.startsWith(want))) fail(`no row ${want}: ${JSON.stringify(rows)}`);
}

async function checkTheEnd(win: Page, daemon: Daemon, sessionId: string, place: number) {
  await win.evaluate(async () => {
    await (window as unknown as { __vm: { get(pane: number): Pane } }).__vm
      .get(1)
      .attach.endSession("user_exit");
  });
  const after = await snapshot(win);
  if (after.sessionId !== sessionId) fail("a refused end unbound the pane");
  const last = (await rowsOf(win)).pop() ?? "";
  if (!last.startsWith(`warning:session not ended: ${DAMAGE} ${place}.`))
    fail(`the end's refusal reads: ${last}`);
  const manifest = await daemon.get("/api/session/" + sessionId);
  if (manifest.status !== "interrupted") fail(`the status is ${String(manifest.status)}`);
}

function endedOutcomes(state: string): string[] {
  const traces = join(state, "electron", "logs", "traces");
  const boot = readdirSync(traces).sort().pop() ?? "";
  return readFileSync(join(traces, boot, "server.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((entry) => JSON.parse(entry) as { name: string; payload: Record<string, unknown> })
    .filter((entry) => entry.name === "SESSION_ENDED")
    .map((entry) => String(entry.payload.outcome));
}

async function run(app: ElectronApplication, state: string): Promise<string> {
  const win = await app.firstWindow({ timeout: 30_000 });
  await waitForApp(win);
  await setContentSize(app);
  const repository = scratchRepository("damaged-record", { files: { "src/cart.ts": BASE } });
  await bindPaneAsUser(win, "deterministic", { folder: repository });
  const daemon = daemonOf(win);
  const sessionId = await threeTurns(win);
  const cart = join((await snapshot(win)).workspacePath, "src/cart.ts");
  await typeIntoTheFile(win);
  const { file, place, before } = damage(join(state, "sessions", sessionId, "record"));
  await checkTheSave(win, app, cart, place);
  await checkTheTurn(win, place);
  await checkTheEnd(win, daemon, sessionId, place);
  if (!before.equals(readFileSync(file))) fail("the record's bytes changed");
  const outcomes = JSON.stringify(endedOutcomes(state));
  if (outcomes !== JSON.stringify(["torn"])) fail(`SESSION_ENDED outcomes ${outcomes}`);
  const deleted = await daemon.call("DELETE", "/api/session/" + sessionId);
  if (deleted.status !== 204) fail(`delete answered ${deleted.status}`);
  return `record damaged at seq ${place}; save refused with the text kept and the file unchanged; turn refused; end refused (SESSION_ENDED torn), status interrupted; ${before.length} bytes unchanged; delete 204`;
}

async function main(): Promise<void> {
  const state = scratchDir("damaged-record-state-");
  const launch = launchArgs({
    home: state,
    env: {
      HOME: scratchDir("damaged-record-home-"),
      UV_CACHE_DIR: process.env.UV_CACHE_DIR ?? join(process.env.HOME ?? "", ".cache", "uv"),
    },
  });
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let status = 1;
  try {
    console.log(`damaged_record: ok — ${await run(app, state)}`);
    status = 0;
  } catch (error) {
    console.error(`damaged_record: FAIL — ${(error as Error).message}`);
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup({ keep: status !== 0 });
  }
  process.exit(status);
}

void main();
