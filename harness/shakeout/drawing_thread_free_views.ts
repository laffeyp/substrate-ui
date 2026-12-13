// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { Page } from "playwright";
import { closeView, openView, VIEWS, type View } from "../library/long_pane_views";
import {
  between,
  CHARS,
  KEY_MS,
  pageNow,
  readSampler,
  slowest,
  VIEW_SAMPLER,
} from "../library/frame_sampler";
import {
  distribution,
  distributionLine,
  formatMilliseconds,
  type Distribution,
} from "../library/statistics";
import { sleep } from "../library/step_verdicts";

const VIEW_TYPING_MS = 4000;
const VIEW_SETTLE_MS = 1500;
const VIEW_MIN_KEYS = 40;
const STREAM_MS = 100;
const FRAME_CHUNKS = 50;

// ── the views that read a pane's whole record (sprint 724)
// ────────────────────────────────────────

interface ViewRun {
  view: View;
  drawnMs: number;
  keys: Distribution;
  undrawn: number;
  worstFrame: number;
}

/** The input bar a person types in with the view open: the pane's own in the meta view, the
 * terminal's under the editor. */
const INPUT_BAR = "textarea[data-input-bar]";

async function typeInBar(win: Page, ms: number): Promise<void> {
  const bar = win.locator(INPUT_BAR).filter({ visible: true }).last();
  await bar.click();
  const end = Date.now() + ms;
  for (let step = 0; Date.now() < end; step++) {
    await win.keyboard.press(CHARS[step % CHARS.length]);
    await sleep(KEY_MS);
  }
  await win.keyboard.press("Meta+a");
  await win.keyboard.press("Backspace");
}

/** Opens each view on pane 2 in turn and types into the input bar while frames arrive in pane 2. */
export async function viewsPhase(win: Page): Promise<ViewRun[]> {
  await win.evaluate(VIEW_SAMPLER);
  const out: ViewRun[] = [];
  for (const view of VIEWS) {
    const opened = Date.now();
    await openView(win, view);
    const drawnMs = Date.now() - opened;
    await sleep(VIEW_SETTLE_MS);
    await win.evaluate(
      `window.__vf.keys.length = 0; window.__vf.waiting = []; window.__vf.on = true; window.__vf.start(${FRAME_CHUNKS}, ${STREAM_MS}); null`,
    );
    const from = await pageNow(win);
    await typeInBar(win, VIEW_TYPING_MS);
    const to = await pageNow(win);
    await win.evaluate("window.__vf.stop(); window.__vf.on = false; null");
    await sleep(300);
    const keys = await win.evaluate<{ stamp: number; drawn: number | null }[]>(
      "window.__vf.keys.map(function (k) { return { stamp: k.stamp, drawn: k.drawn }; })",
    );
    const frames = (await readSampler(win)).frames;
    const late = keys.filter((k) => k.drawn !== null).map((k) => (k.drawn as number) - k.stamp);
    out.push({
      view,
      drawnMs,
      keys: distribution(late),
      undrawn: keys.filter((k) => k.drawn === null).length,
      worstFrame: slowest(between(frames, from, to)),
    });
    await closeView(win, view);
    await sleep(500);
  }
  return out;
}

export function printViews(runs: ViewRun[], envelopes: number): void {
  console.log(
    `drawing_thread_free: the views that read the pane's record, each open on pane 2 (${envelopes} envelopes) with a frame of ${FRAME_CHUNKS + 3} envelopes every ${STREAM_MS} ms and a key every ${KEY_MS} ms`,
  );
  for (const run of runs)
    console.log(
      `  ${run.view}: drawn ${formatMilliseconds(run.drawnMs)} ms after it was asked for; keypress to draw ${distributionLine(run.keys)}; ${run.undrawn} undrawn; worst frame gap ${formatMilliseconds(run.worstFrame)} ms`,
    );
}

/** Each view's keypress-to-draw p99 against the bound, and enough keys to say. */
export function judgeViews(runs: ViewRun[], bound: number): { ok: boolean; said: string } {
  const bad = runs.filter(
    (run) => run.keys.n < VIEW_MIN_KEYS || run.keys.p99 > bound || run.undrawn > 0,
  );
  const said = runs
    .map((run) => `${run.view} p99 ${formatMilliseconds(run.keys.p99)} ms`)
    .join(", ");
  return {
    ok: bad.length === 0,
    said: `views (bound ${bound}): ${said}${bad.length ? `; over: ${bad.map((run) => run.view).join(", ")}` : ""}`,
  };
}
