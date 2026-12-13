// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { Locator, Page } from "playwright";
import type { Tracked } from "../library/request_tracker";
import { pollUntil } from "../library/step_verdicts";

export interface CardRead {
  drawnAt: number | null;
  firstFrameAt: number | null;
  exitAt: number | null;
  echo: number[];
  keys: { key: string; at: number }[];
}

/** Installed before the pick: the first time the card is in the pane, its first frame, each typed
 *  byte's echo (the card's text holds the prompt and the typed prefix), the exit (the card's retry
 *  button), and every keydown with its time, all on the page's clock. */
export const watchCard = (win: Page, pane: number, typed: string, prompt: string) =>
  win.evaluate(`(function () {
  var pane = ${pane}, typed = ${JSON.stringify(typed)}, prompt = ${JSON.stringify(prompt)};
  var all = window.__signin = window.__signin || {};
  var rec = all[pane] = { drawnAt: null, firstFrameAt: null, exitAt: null, echo: [], keys: [] };
  var card = null;
  var seen = function () {
    var root = document.querySelector('[data-pane="' + pane + '"]');
    if (!root) return;
    if (!card || !card.isConnected) {
      var span = Array.prototype.slice.call(root.querySelectorAll('span')).filter(function (s) { return s.textContent === 'login inside substrate'; })[0];
      card = (span && span.parentElement && span.parentElement.parentElement) || null;
      if (card) { card.setAttribute('data-signin-gate-card', String(pane)); if (rec.drawnAt === null) rec.drawnAt = Date.now(); }
    }
    if (!card) return;
    var text = card.textContent || '', now = Date.now();
    if (rec.firstFrameAt === null && text.indexOf(prompt) >= 0) rec.firstFrameAt = now;
    while (rec.echo.length < typed.length && text.indexOf(prompt + typed.slice(0, rec.echo.length + 1)) >= 0) rec.echo.push(now);
    if (rec.exitAt === null && Array.prototype.slice.call(card.querySelectorAll('button')).some(function (b) { return b.textContent === 'retry'; })) rec.exitAt = now;
  };
  new MutationObserver(seen).observe(document.body, { childList: true, subtree: true, characterData: true });
  document.addEventListener('keydown', function (ev) { rec.keys.push({ key: ev.key, at: Date.now() }); }, true);
  return true;
})()`);

export const readCard = (win: Page, pane: number) =>
  win.evaluate<CardRead | null>(`(window.__signin && window.__signin[${pane}]) || null`);

export const rosterListsCli = (win: Page, pane: number, cli: string) =>
  win.evaluate<boolean>(`(function () {
  var c = window.__vm.get(${pane});
  if (!c) return false;
  return (c.snapshot().driverGroups || []).some(function (g) { return g.entries.indexOf(${JSON.stringify(cli)}) >= 0; });
})()`);

/** The element's own click handler, dispatched in the page: with eight panes a resize gutter can
 *  lie over a row or a button in a narrow pane, and Playwright's click refuses a point another
 *  element intercepts (card 670 clicks its task link the same way). */
export const domClick = (target: Locator) =>
  target.evaluate((element) => {
    (element as HTMLElement).click();
  });

/** In an unbound pane: the sandbox row, the CLI's row, then guidance, length and tone (the picks
 *  bind the pane, as cli_login_signals.ts does; no session opens until a message is sent). Resolves
 *  with the time of the click on the CLI's row, the pick that asks for the status. */
export async function pickCli(win: Page, pane: number, cli: string): Promise<number> {
  const inPane = (selector: string) => win.locator(`[data-pane="${pane}"] ${selector}`);
  // A miss names the action it was on, not only Playwright's timeout.
  const act = async (what: string, action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (err) {
      throw new Error(`${what}: ${(err as Error).message.split("\n")[0]}`);
    }
  };
  await act("the path input click", () => inPane(`[data-ws-input="${pane}"]`).click());
  await win.keyboard.press("Enter");
  await act("the model half arming", () =>
    inPane('[data-model-half][data-armed="1"]').first().waitFor({ state: "visible" }),
  );
  const row = inPane(`[data-model-row="${cli}"] > span`).first();
  if (!(await row.isVisible()))
    await act("the cli agents header click", () =>
      domClick(inPane('[data-model-row="cli agents"] > span').first()),
    );
  await act(`the ${cli} row showing`, () => row.waitFor({ state: "visible" }));
  const pickAt = Date.now();
  await act(`the ${cli} row click`, () => domClick(row));
  await act("the guidance row click", () => domClick(inPane('[data-guidance-row="auto"]').first()));
  await act("the length row click", () => domClick(inPane('[data-length-row="normal"]').first()));
  await act("the tone row click", () => domClick(inPane('[data-tone-row="neutral"]').first()));
  return pickAt;
}

/** One request as the log tells it: "never sent", "never answered", or its answer time and its lag
 * from `from`. */
export function told(entry: Tracked | undefined, from?: number): string {
  if (!entry) return "never sent";
  if (entry.tResponse === null) return "never answered";
  return `answered ${entry.tResponse - entry.t0} ms after it was sent${from === undefined ? "" : ` (+${entry.t0 - from} ms from the trigger)`}`;
}

/** The card as last read, waited for up to `bound` until `set` holds of it. */
export const waitCard = (
  win: Page,
  pane: number,
  what: string,
  bound: number,
  set: (card: CardRead) => boolean,
) =>
  pollUntil(
    what,
    bound,
    () => readCard(win, pane),
    (card) => card !== null && set(card),
  ).catch(() => readCard(win, pane));
