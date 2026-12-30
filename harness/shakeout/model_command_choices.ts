// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// /model offers every model the picker lists, and a pick changes the model from the next message.
//
// The app runs on the live roster: the installed command-line programs and Ollama.
//
// Steps: bind pane 1; "/model " offers an entry for every provider the picker lists, named
// "<provider> <model id>" or, for Ollama, "<model name>". The pane is put on the last entry, past
// the menu's 12 rows: "/model " opens with it marked current, highlighted and on screen. The menu
// shows at most 12 rows of one line each and the input bar stays in the window; arrow up and arrow
// down start from the highlighted entry and keep the lit row in view. /model with the first claude
// entry, send a message, which opens the session; "/model " opens on that entry; /model with the
// second claude entry, send a message. The record's reply of each turn names the provider and the
// model that ran it, and the manifest holds the second model.

import { _electron as electron } from "playwright";
import type { Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { settled, waitForApp, waitForExpression } from "../library/window_reading";
import { daemonOf } from "../library/daemon_client";
import { sendMessage } from "../library/pane_driving";

const SNAPSHOT = `window.__vm.get(1).snapshot()`;
const ROWS = `Array.from(document.querySelectorAll('[data-pane="1"] [data-slash-row]')).filter((e) => e.offsetParent !== null).map((e) => e.getAttribute("data-slash-row"))`;
const MENU = `(() => {
  const pane = document.querySelector('[data-pane="1"]');
  const bar = pane.querySelector("[data-input-bar]").getBoundingClientRect();
  const rows = Array.from(pane.querySelectorAll("[data-slash-row]"));
  const seen = rows.filter((row) => {
    const box = row.getBoundingClientRect();
    const at = document.elementFromPoint(box.left + 20, box.top + box.height / 2);
    return !!at && row.contains(at);
  });
  const lit = rows.find((row) => row.getAttribute("data-lit") === "1");
  const names = (list) => list.map((row) => row.getAttribute("data-slash-row"));
  return {
    barInWindow: bar.top >= 0 && bar.bottom <= innerHeight,
    seen: seen.length,
    heights: Array.from(new Set(rows.map((row) => Math.round(row.getBoundingClientRect().height)))),
    current: names(rows.filter((row) => row.getAttribute("data-current") === "1")),
    lit: lit ? lit.getAttribute("data-slash-row") : null,
    litSeen: !!lit && seen.includes(lit),
  };
})()`;
const MENU_ROWS = 12;
const RETURNED = `${SNAPSHOT}.rawEnvelopes.filter((e) => e.kind === "Returned").length`;
const TURN_BOUND = 180_000;

type Providers = { entry: string; listsModels: boolean }[];
type Reply = { turn: number; model: string };
type Menu = {
  barInWindow: boolean;
  seen: number;
  heights: number[];
  current: string[];
  lit: string | null;
  litSeen: boolean;
};

async function offered(win: Page): Promise<string[]> {
  const bar = win.locator('[data-pane="1"] [data-input-bar]').first();
  await bar.click();
  await bar.fill("");
  await bar.fill("/model ");
  await settled(win);
  return win.evaluate<string[]>(ROWS);
}

function providersWithoutAnEntry(providers: Providers, rows: string[]): string[] {
  return providers
    .filter(({ entry, listsModels }) =>
      listsModels
        ? !rows.some((row) => row.startsWith(`/model ${entry} `))
        : !rows.includes(`/model ${entry}`),
    )
    .map(({ entry }) => entry);
}

async function checkMenu(win: Page, rows: string[], current: string): Promise<void> {
  const menu = await win.evaluate<Menu>(MENU);
  if (!menu.barInWindow || menu.seen > MENU_ROWS || menu.heights.length !== 1)
    throw new Error(`"/model " draws ${JSON.stringify(menu)}`);
  if (menu.current.join() !== current || menu.lit !== current || !menu.litSeen)
    throw new Error(`"/model " opens as ${JSON.stringify(menu)}; want ${current} lit and in view`);
  await arrowUp(win, rows, current);
  await arrowDown(win, rows, current);
}

async function arrowUp(win: Page, rows: string[], current: string): Promise<void> {
  for (let press = 1; press <= MENU_ROWS * 2; press++) {
    await win.keyboard.press("ArrowUp");
    await settled(win);
    const lit = await win.evaluate<Menu>(MENU);
    const want = rows[Math.max(0, rows.indexOf(current) - press)];
    if (lit.lit !== want || !lit.litSeen || !lit.barInWindow)
      throw new Error(`after ${press} arrow ups the menu draws ${JSON.stringify(lit)}`);
  }
}

async function arrowDown(win: Page, rows: string[], current: string): Promise<void> {
  await offered(win);
  await win.keyboard.press("ArrowDown");
  await settled(win);
  const menu = await win.evaluate<Menu>(MENU);
  const below = rows[rows.indexOf(current) + 1] ?? null;
  if (menu.lit !== below || (below !== null && !menu.litSeen))
    throw new Error(`the first arrow down draws ${JSON.stringify(menu)}; want ${below} lit`);
}

async function pickPastTheMenu(win: Page, rows: string[]): Promise<void> {
  const last = rows[rows.length - 1];
  if (rows.length <= MENU_ROWS) throw new Error(`only ${rows.length} entries: none is past row 12`);
  await sendMessage(win, last);
  await waitForExpression(win, `${SNAPSHOT}.driver === ${JSON.stringify(last.split(" ")[1])}`, {
    timeout: 10_000,
  });
  await checkMenu(win, await offered(win), last);
}

async function takeLiveTurn(win: Page, turn: number): Promise<void> {
  await sendMessage(win, "Reply with the one word: ready");
  await waitForExpression(win, `${RETURNED} >= ${turn}`, { timeout: TURN_BOUND }).catch(
    async () => {
      throw new Error(
        `turn ${turn} did not return; last rows ${await win.evaluate<string>(`JSON.stringify(${SNAPSHOT}.transcript.slice(-3).map((r) => r.text))`)}`,
      );
    },
  );
}

async function pick(win: Page, row: string): Promise<void> {
  const id = row.slice("/model claude ".length);
  await sendMessage(win, row);
  await waitForExpression(
    win,
    `${SNAPSHOT}.driver === "claude" && ${SNAPSHOT}.driverVersion.claude === ${JSON.stringify(id)}`,
    { timeout: 10_000 },
  ).catch(async () => {
    throw new Error(
      `${row} left driver ${await win.evaluate<string>(`String(${SNAPSHOT}.driver)`)} and versions ${await win.evaluate<string>(`JSON.stringify(${SNAPSHOT}.driverVersion)`)}`,
    );
  });
}

async function main(): Promise<void> {
  const launch = launchArgs({ roster: "live" });
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await bindPaneAsUser(win);

    const providers = await win.evaluate<Providers>(
      `${SNAPSHOT}.driverGroups.flatMap((g) => g.entries).map((entry) => ({ entry, listsModels: !!${SNAPSHOT}.cliVersions?.[entry] }))`,
    );
    const rows = await offered(win);
    const missing = providersWithoutAnEntry(providers, rows);
    if (!rows.length || missing.length)
      throw new Error(
        `"/model " offers ${rows.length} entries; providers with none: ${missing.join(", ")}`,
      );
    await pickPastTheMenu(win, rows);
    const claude = rows.filter((row) => row.startsWith("/model claude "));
    if (claude.length < 2) throw new Error(`fewer than two claude entries: ${claude.join(", ")}`);
    const [first, second] = claude;
    const ids = [first, second].map((row) => row.slice("/model claude ".length));

    await pick(win, first);
    await takeLiveTurn(win, 1);
    await checkMenu(win, await offered(win), first);
    await pick(win, second);
    await takeLiveTurn(win, 2);

    const replies = await win.evaluate<Reply[]>(
      `${SNAPSHOT}.rawEnvelopes.filter((e) => e.kind === "ModelReply").map((e) => ({ turn: e.payload.turn_index, model: e.payload.usage.model }))`,
    );
    const ran = [0, 1].map(
      (turn) => replies.filter((reply) => reply.turn === turn).slice(-1)[0]?.model,
    );
    if (ran[0] !== `claude:${ids[0]}` || ran[1] !== `claude:${ids[1]}`)
      throw new Error(`the record's replies ran ${JSON.stringify(ran)}; picked ${ids.join(", ")}`);
    const sessionId = await win.evaluate<string>(`${SNAPSHOT}.sessionId`);
    const manifest = await daemonOf(win).get(`/api/session/${sessionId}`);
    const settings = manifest.driver_params as { driver_version?: string } | null;
    if (manifest.driver !== "claude" || settings?.driver_version !== ids[1])
      throw new Error(
        `the manifest holds ${JSON.stringify(manifest.driver)} ${JSON.stringify(settings)}`,
      );
    console.log(
      `model_command_choices: ok — "/model " offers ${rows.length} entries over ${providers.length} providers; turn 1 ran ${ran[0]}, turn 2 ran ${ran[1]}`,
    );
    code = 0;
  } catch (error) {
    console.error(`model_command_choices: FAIL — ${(error as Error).message}`);
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup();
  }
  process.exit(code);
}

void main();
