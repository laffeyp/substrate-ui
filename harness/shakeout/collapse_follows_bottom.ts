// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A tool card at the bottom of the transcript is opened and closed: no blank space is left below,
// the view is at the bottom, and the next turn is followed.

import { _electron as electron, type Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { daemonOf } from "../library/daemon_client";
import { launchArgs } from "../library/launch";
import { settled, waitForApp, waitForExpression } from "../library/window_reading";

const SCROLLER = `Array.from(document.querySelectorAll('[data-vm-transcript-scroller="1"]')).find((e) => e.offsetParent !== null)`;
const PARKED = `window.__vm.get(1).snapshot().parkReason !== null`;
const script = [["bash", ["seq 1 400"]]];

interface Place {
  gap: number;
  blank: number;
  content: number;
}

const placeOf = (win: Page) =>
  win.evaluate<Place>(`(() => { const s = ${SCROLLER};
    const rows = Array.from(s.querySelectorAll("[data-windowing-spacer='bottom']")).map((e) => e.previousElementSibling.getBoundingClientRect().bottom);
    const end = s.getBoundingClientRect().top - s.scrollTop + s.scrollHeight;
    return { gap: Math.round(s.scrollHeight - s.scrollTop - s.clientHeight), blank: Math.round(end - Math.max(...rows)), content: s.scrollHeight }; })()`);

async function toggleLastCard(win: Page): Promise<void> {
  await win.locator("details > summary").filter({ visible: true }).last().click();
  await settled(win);
  await settled(win);
}

async function main(): Promise<void> {
  const launch = launchArgs();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  const fails: string[] = [];
  const check = (held: boolean, what: string) => {
    console.log(`${held ? "ok  " : "FAIL"} ${what}`);
    if (!held) fails.push(what);
  };
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1200, 700));
    await bindPaneAsUser(win);
    const made = await daemonOf(win).post("/api/session", {
      driver: "deterministic",
      driver_params: { script },
    });
    await win.evaluate(
      `window.__vm.get(1).attach.attachExisting(${JSON.stringify(made.session_id)})`,
    );
    await waitForExpression(
      win,
      `window.__vm.get(1).snapshot().sessionId === ${JSON.stringify(made.session_id)}`,
      { timeout: 10_000 },
    );
    for (const text of ["one", "two", "three", "four", "run it"]) {
      await win.evaluate(`window.__vm.get(1).input.sendTurn(${JSON.stringify(text)})`);
      await waitForExpression(win, PARKED, { timeout: 30_000 });
      await settled(win);
    }
    const before = await placeOf(win);
    check(before.gap <= 24, `the view starts at the bottom (${before.gap}px above it)`);
    await toggleLastCard(win);
    const short = await placeOf(win);
    check(
      short.content < before.content - 100,
      `closing the card takes its height away (${before.content} to ${short.content}px)`,
    );
    check(short.gap <= 24, `the view is at the bottom after the close (${short.gap}px above it)`);
    await toggleLastCard(win);
    const open = await placeOf(win);
    check(
      open.content > short.content + 100,
      `the card opened again (${short.content} to ${open.content}px)`,
    );
    check(open.gap > 24, `its header stays in place while it opens (${open.gap}px below the view)`);
    await toggleLastCard(win);
    const closed = await placeOf(win);
    check(
      closed.blank <= before.blank + 4,
      `no blank space is left under the last row (${before.blank}px at first, now ${closed.blank}px)`,
    );
    check(closed.gap <= 24, `the view is at the bottom again (${closed.gap}px above it)`);
    await win.evaluate(`window.__vm.get(1).input.sendTurn("after")`);
    await waitForExpression(win, PARKED, { timeout: 30_000 });
    await settled(win);
    await waitForExpression(
      win,
      `(() => { const s = ${SCROLLER}; return s.scrollHeight - s.scrollTop - s.clientHeight <= 24; })()`,
      { timeout: 2_000 },
    ).catch(() => undefined);
    const after = await placeOf(win);
    check(
      after.content > closed.content,
      `the next turn drew (${closed.content} to ${after.content}px)`,
    );
    check(after.gap <= 24, `the next turn is followed (${after.gap}px above the bottom)`);
    const reading = await win.evaluate<{ at: number }>(
      `(() => { const s = ${SCROLLER}; const b = s.getBoundingClientRect(); return { at: b.left + b.width / 2 }; })()`,
    );
    await win.mouse.move(reading.at, 350);
    await win.mouse.wheel(0, -12_000);
    await settled(win);
    await settled(win);
    const header = await win
      .locator("details > summary")
      .filter({ visible: true })
      .first()
      .elementHandle();
    if (!header) throw new Error("no card header is drawn");
    await header.scrollIntoViewIfNeeded();
    await settled(win);
    const held = (await header.boundingBox())?.y ?? 0;
    await header.click();
    await settled(win);
    await settled(win);
    const moved = Math.abs(((await header.boundingBox())?.y ?? Infinity) - held);
    check(moved <= 2, `scrolled up, a header stays where it was clicked (${moved.toFixed(0)}px)`);
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup();
  }
  console.log(
    fails.length
      ? `collapse_follows_bottom: ${fails.length} FAILED`
      : "collapse_follows_bottom: ok",
  );
  process.exit(fails.length ? 1 : 0);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(2);
});
