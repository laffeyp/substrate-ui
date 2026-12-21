// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Shared drivers for the editor's multi-pane scenarios (sprint 500;
// process/planning/2026-11-14-editor-features/SCENARIOS-2026-11-14-multi-pane.md).
//
// Fixtures are large and real: every file of harness/fixtures/code (12 languages) spread over
// folders three to five deep, and two long files, each every fixture joined three times over
// (thousands of lines). Each step is read three ways: the DOM (tab row, shown code), the pixel
// anchor (tab count, folds), and after quit the EDITOR_DRAWN record whose proc_seq the anchor
// carries.

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright";
import { settled } from "../library/window_reading";
import type { WindowRecord } from "../library/trace_reading";
import { readPixels } from "../pixel/editor_anchor_reading";

export interface Step {
  label: string;
  pane: number;
  tabs: string[];
  active: string | null;
  anchorSeq: number | null;
  anchorTabs: number | null;
  folds: string;
  shot: string;
}

export async function read(win: Page, label: string, pane: number, shots: string): Promise<Step> {
  if (
    !(await win
      .locator("[data-editor-view]")
      .first()
      .isVisible()
      .catch(() => false))
  ) {
    const why = await win.evaluate(() => ({
      view: (window as unknown as { __vm?: { activePaneId?: number } }).__vm?.activePaneId,
      tabs: Array.from(document.querySelectorAll("[data-editor-tab]")).map((e) =>
        e.getAttribute("data-editor-tab"),
      ),
    }));
    throw new Error(
      `${label}: the editor is not on screen after it was opened (focused pane ${String(why.view)}; tabs in the DOM ${JSON.stringify(why.tabs)})`,
    );
  }
  const dom = await win.evaluate(() => {
    const tabs = Array.from(document.querySelectorAll("[data-editor-tab]")).filter(
      (e) => (e as HTMLElement).offsetParent !== null,
    );
    return {
      tabs: tabs.map((e) => e.getAttribute("data-editor-tab")!),
      active:
        tabs.find((e) => e.getAttribute("data-active") === "1")?.getAttribute("data-editor-tab") ??
        null,
    };
  });
  mkdirSync(shots, { recursive: true });
  const shot = join(shots, `${label.replace(/[^a-z0-9]+/gi, "-")}.png`);
  let px = await readPixels(win, shot, 0);
  for (
    let k = 0;
    k < 20 && ("error" in px.anchor2 || px.anchor2.tab_count !== dom.tabs.length);
    k++
  ) {
    await settled(win);
    px = await readPixels(win, shot, 0);
  }
  const a1 = "error" in px.anchor ? null : px.anchor;
  const a2 = "error" in px.anchor2 ? null : px.anchor2;
  return {
    label,
    pane,
    ...dom,
    anchorSeq: a2?.seq ?? null,
    anchorTabs: a2?.tab_count ?? null,
    folds: a1
      ? `${a1.left_folded ? "L" : "-"}${a1.right_folded ? "R" : "-"}${a1.bottom_folded ? "B" : "-"}`
      : "?",
    shot,
  };
}

export class StepReader {
  private label = "start";

  get at(): string {
    return this.label;
  }

  read(win: Page, label: string, pane: number, shots: string): Promise<Step> {
    this.label = label;
    return read(win, label, pane, shots);
  }
}

export function report(gate: string, steps: Step[], recs: WindowRecord[]): string[] {
  const errs: string[] = [];
  console.log(`${gate}: step | pane | DOM tabs (active) | pixels tabs, folds | trace`);
  for (const s of steps) {
    const rec = s.anchorSeq === null ? undefined : recs.find((r) => r.proc_seq === s.anchorSeq);
    const trace = rec
      ? `${rec.name} pane ${rec.pane_id} tabs ${String(rec.payload.tab_count)}`
      : "no record";
    console.log(
      `  ${s.label} | ${s.pane} | ${s.tabs.length} [${s.tabs.map((t) => t.split("/").pop()).join(", ")}] (${s.active?.split("/").pop() ?? "none"}) | ${s.anchorTabs ?? "?"}, ${s.folds} | ${trace}`,
    );
    if (s.anchorTabs !== s.tabs.length)
      errs.push(
        `${s.label}: the pixels say ${String(s.anchorTabs)} tabs, the DOM ${s.tabs.length}`,
      );
    if (!rec || rec.name !== "EDITOR_DRAWN")
      errs.push(
        `${s.label}: the anchor's seq ${String(s.anchorSeq)} names ${rec ? rec.name : "no record"}`,
      );
    else {
      if (rec.pane_id !== s.pane)
        errs.push(
          `${s.label}: EDITOR_DRAWN names pane ${String(rec.pane_id)}, the step was in pane ${s.pane}`,
        );
      if (Number(rec.payload.tab_count) !== s.tabs.length)
        errs.push(
          `${s.label}: EDITOR_DRAWN tab_count ${String(rec.payload.tab_count)}, the DOM ${s.tabs.length}`,
        );
    }
  }
  return errs;
}
