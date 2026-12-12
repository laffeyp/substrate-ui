// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The meta view's stream and graph lens follows the bottom until scrolled up (UI sprint 158), the
// transcript's rule (sprint 102).
//
// Steps: bind pane 1 (deterministic); ⌘M; send turns until the stream overflows; at the bottom a
// new turn keeps the view at the bottom; a click on a row at the bottom selects its seq and the row
// keeps its place, its inspector under it (sprint 710); scrolled up, a new turn leaves the view
// where it was; back at the bottom, a new turn follows again.

import { _electron as electron } from "playwright";
import type { Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { settled, waitForApp, waitForExpression } from "../library/window_reading";

// Plain-string evaluates: esbuild's __name helper does not exist in the page.
const SCROLLER = `Array.from(document.querySelectorAll("[data-stream-scroll]")).find((e) => e.offsetParent !== null)`;
const POS = `(() => { const s = ${SCROLLER}; return { top: s.scrollTop, gap: s.scrollHeight - s.scrollTop - s.clientHeight, h: s.scrollHeight, view: s.clientHeight }; })()`;
type Pos = { top: number; gap: number; h: number; view: number };

async function send(win: Page, text: string): Promise<void> {
  // Sprint 724: the lens draws the rows in view, so the rows in the DOM do not count the record,
  // and a view scrolled up does not draw the rows a turn adds at the bottom. The height of what the
  // scroller holds does: every row adds one row's height to it (the scroll height does not, while
  // the rows are shorter than the view), and a turn adds more than five.
  const ROWS = `Array.from((${SCROLLER}).children).reduce((sum, el) => sum + el.getBoundingClientRect().height, 0)`;
  const before = (await win.evaluate(ROWS)) as number;
  await win.evaluate(`window.__vm.get(1).sendTurn(${JSON.stringify(text)})`);
  await waitForExpression(win, `${ROWS} > ${before} + 5 * 26`, { timeout: 20_000 });
  await settled(win);
}

/** A seq selected while following holds (sprint 710). A click on a row in the lower half of the
 *  view opens its inspector under it; the stream was following, and the rows the inspector adds
 *  carried the view to the bottom: the row moved up the view by the inspector's height (298 px,
 *  2026-12-05), out of it for a row near the top. The row now keeps its place, and the inspector is
 *  under it. Returns what held, for the verdict line. */
async function selectionHolds(win: Page): Promise<string> {
  const pick = await win.evaluate<{
    seq: string;
    at: number;
  } | null>(`(() => { const s = ${SCROLLER}; const box = s.getBoundingClientRect();
    const row = Array.from(s.querySelectorAll("[data-stream-row]")).find((e) => { const b = e.getBoundingClientRect(); return b.top > box.top + box.height * 0.5 && b.bottom < box.bottom - 40; });
    return row ? { seq: row.getAttribute("data-stream-row"), at: row.getBoundingClientRect().top - box.top } : null; })()`);
  if (!pick) throw new Error("no stream row in the lower half of the view to select");
  await win.locator(`[data-stream-row="${pick.seq}"]`).first().click();
  await waitForExpression(
    win,
    `!!(${SCROLLER}).querySelector('[data-stream-inspector="${pick.seq}"]')`,
    { timeout: 10_000 },
  );
  await settled(win);
  const lit = await win.evaluate<{
    at: number;
    insAt: number;
    view: number;
    gap: number;
  }>(`(() => { const s = ${SCROLLER}; const box = s.getBoundingClientRect();
    const row = s.querySelector('[data-stream-row="${pick.seq}"]'); const ins = s.querySelector('[data-stream-inspector="${pick.seq}"]');
    return { at: row.getBoundingClientRect().top - box.top, insAt: ins.getBoundingClientRect().top - box.top, view: s.clientHeight, gap: s.scrollHeight - s.scrollTop - s.clientHeight }; })()`);
  if (Math.abs(lit.at - pick.at) > 2)
    throw new Error(
      `seq ${pick.seq}, selected while following, moved from ${pick.at.toFixed(0)}px to ${lit.at.toFixed(0)}px in the view`,
    );
  if (!(lit.insAt > lit.at && lit.insAt < lit.view))
    throw new Error(
      `seq ${pick.seq}'s inspector is not under its row in the view: row ${lit.at.toFixed(0)}px, inspector ${lit.insAt.toFixed(0)}px of ${lit.view}px`,
    );
  if (lit.gap <= 24)
    throw new Error(
      `the stream is still at the bottom after the selection (gap ${lit.gap.toFixed(0)}px): it followed the rows the inspector drew`,
    );
  return `seq ${pick.seq} held at ${lit.at.toFixed(0)}px (was ${pick.at.toFixed(0)}px), its inspector under it`;
}

async function main(): Promise<void> {
  const launch = launchArgs();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1512, 945));
    await bindPaneAsUser(win);
    await win.keyboard.press("Meta+m");
    await waitForExpression(win, `!!(${SCROLLER})`, { timeout: 15_000 }).catch(() => {
      throw new Error("the stream has no [data-stream-scroll] scroller");
    });
    let p = (await win.evaluate(POS)) as Pos;
    for (let i = 0; i < 12 && p.h <= p.view + 200; i++) {
      await send(win, `turn ${i}`);
      p = (await win.evaluate(POS)) as Pos;
    }
    if (p.h <= p.view + 200) throw new Error(`the stream never overflowed: ${JSON.stringify(p)}`);
    if (p.gap > 24)
      throw new Error(`at the start the stream is not at the bottom: ${JSON.stringify(p)}`);

    await send(win, "while at the bottom");
    p = (await win.evaluate(POS)) as Pos;
    if (p.gap > 24)
      throw new Error(`a turn at the bottom left the view ${p.gap.toFixed(0)}px above it`);

    const heldPick = await selectionHolds(win);

    await win.evaluate(
      `(() => { const s = ${SCROLLER}; s.scrollTop = Math.max(0, s.scrollTop - 200); s.dispatchEvent(new Event("scroll")); })()`,
    );
    await settled(win);
    const held = (await win.evaluate(POS)) as Pos;
    await send(win, "while scrolled up");
    p = (await win.evaluate(POS)) as Pos;
    if (Math.abs(p.top - held.top) > 1)
      throw new Error(`scrolled up, a turn moved the view from ${held.top} to ${p.top}`);

    await win.evaluate(
      `(() => { const s = ${SCROLLER}; s.scrollTop = s.scrollHeight; s.dispatchEvent(new Event("scroll")); })()`,
    );
    await settled(win);
    await send(win, "back at the bottom");
    p = (await win.evaluate(POS)) as Pos;
    if (p.gap > 24)
      throw new Error(`back at the bottom, a turn left the view ${p.gap.toFixed(0)}px above it`);
    console.log(
      `stream_follows_bottom: ok — followed at the bottom, ${heldPick}, held at ${held.top.toFixed(0)}px when scrolled up, followed again (stream ${p.h}px in a ${p.view}px view)`,
    );
    code = 0;
  } catch (e) {
    console.error(`stream_follows_bottom: FAIL — ${(e as Error).message}`);
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup();
  }
  process.exit(code);
}

main();
