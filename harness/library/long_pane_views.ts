// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The views that read a focused pane's whole record, opened and closed (sprint 724), shared by the
// frame profile (harness/shakeout/fold_frame_profile.ts) and the drawing-thread gate
// (harness/shakeout/drawing_thread_free.ts). Each re-derived over every envelope each time the
// record grew until sprint 724, so each is opened on a long pane and measured with the pane
// streaming:
//   meta-down        the meta view's stream lens, rows down (⌘M)
//   meta-side        the stream lens and the side graph
//   editor           the editor view: its follow effect, the files column and the inspector's
//                    column
//   editor-activity  the editor's left column on its activity tab
//   editor-inspector the inspector on a file the record touched (sample.py of the long-session
//   fixture)
// `openView` returns when the view has drawn; `closeView` leaves it.

import type { Page } from "playwright";
import { waitForExpression } from "./window_reading";
import { setEditor } from "./pane_driving";
import { pollUntil } from "./step_verdicts";

export const VIEWS = [
  "meta-down",
  "meta-side",
  "editor",
  "editor-activity",
  "editor-inspector",
] as const;
export type View = (typeof VIEWS)[number];

const BUDGET_MS = 240_000;
const STREAM_SCROLL =
  "!!Array.from(document.querySelectorAll('[data-stream-scroll]')).find(function (e) { return e.offsetParent !== null; })";

export async function openView(win: Page, view: View): Promise<void> {
  if (view === "meta-down" || view === "meta-side") {
    await win.keyboard.press("Meta+m");
    await waitForExpression(win, STREAM_SCROLL, { timeout: BUDGET_MS, polling: 100 });
    // The direction is the meta view's own and stays as the last view left it.
    await win.getByText(view === "meta-side" ? "→ side" : "⇅ down", { exact: true }).click();
    if (view === "meta-side")
      await win.locator("[data-side-scroll]").waitFor({ timeout: BUDGET_MS });
    return;
  }
  await setEditor(win, true, BUDGET_MS);
  // The left column's tab stays as the last view left it.
  await win
    .locator(`[data-editor-left-tab="${view === "editor-activity" ? "activity" : "files"}"]`)
    .click();
  if (view === "editor-activity")
    await win.locator('[data-editor-activity-tab="1"]').waitFor({ timeout: BUDGET_MS });
  if (view === "editor-inspector") {
    await pollUntil(
      "the tree row sample.py",
      20_000,
      () => win.evaluate<boolean>("!!document.querySelector('[data-tree-row=\"sample.py\"]')"),
      (shown) => shown,
    );
    await win.locator('[data-tree-row="sample.py"]').first().click();
    await win.locator('[data-inspector="1"]').waitFor({ timeout: BUDGET_MS });
  }
}

export async function closeView(win: Page, view: View): Promise<void> {
  if (view === "meta-down" || view === "meta-side") {
    await win.keyboard.press("Meta+m");
    await waitForExpression(win, "!" + STREAM_SCROLL, { timeout: 30_000, polling: 100 });
    return;
  }
  await setEditor(win, false, 30_000);
}
