// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { Locator, Page } from "playwright";
import { daemonOf, type Daemon } from "../library/daemon_client";
import { revealByWheel } from "../library/transcript_reveal";
import { renderEveryTranscriptRow, settled, waitForExpression } from "../library/window_reading";
import { decodePng } from "../pixel/png";
import { cornerAverage, hexColour, inkOf, type Ink, type Rgb } from "../pixel/screenshot_colours";

export type ToolView = "cards" | "text" | "raw";

export const TOOL_GROUND = hexColour("#1a1c20");

export interface ToolOutputSession {
  sessionId: string;
  daemon: Daemon;
}

export async function chooseToolView(win: Page, view: ToolView): Promise<void> {
  await win.keyboard.press("Meta+,");
  await win.locator(`[data-setting-tool-view="${view}"]`).first().click();
  await win.keyboard.press("Escape");
  await settled(win);
}

export async function openToolOutputSession(
  win: Page,
  workspace: string,
  script: unknown[],
  view?: ToolView,
): Promise<ToolOutputSession> {
  const daemon = daemonOf(win);
  const made = await daemon.post("/api/session", {
    driver: "deterministic",
    workspace,
    driver_params: { script },
  });
  const sessionId = made.session_id as string;
  await win.evaluate(
    [
      "(function () {",
      "  var vm = window.__vm;",
      `  return (vm.get(1) || vm.spawn(1)).attach.attachExisting(${JSON.stringify(sessionId)});`,
      "})()",
    ].join("\n"),
  );
  const attached = `window.__vm.get(1).snapshot().sessionId === ${JSON.stringify(sessionId)}`;
  await waitForExpression(win, attached, { timeout: 15_000 });
  await renderEveryTranscriptRow(win);
  if (view) await chooseToolView(win, view);
  return { sessionId, daemon };
}

export async function revealedInk(
  win: Page,
  element: Locator,
  ground: Rgb,
  cut = 25,
): Promise<Ink> {
  await revealByWheel(win, element);
  return inkOf(decodePng(await element.screenshot()), ground, cut);
}

export async function groundAtCorner(win: Page, element: Locator): Promise<Rgb> {
  const box = await element.boundingBox();
  if (!box) throw new Error("no box");
  const image = decodePng(await win.screenshot());
  const scale = image.width / (await win.evaluate(() => window.innerWidth));
  return cornerAverage(image, scale, box);
}
