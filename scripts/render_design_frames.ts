// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The design sheet's frames as PNGs (sprint 403). Each editor card's Track 2 reads its window
// screenshot beside the frame it answers to; this writes those frames from the sheet of record.
//
//   npx tsx scripts/render_design_frames.ts <sheet.html> 24a 24h 16c
//
// writes runs/design/sheet-v11/<id>.png, one per frame card, at device scale 1 so a frame keeps the
// size it is drawn at (1282 px wide for a window frame) and stays small enough to view (Addendum
// A6).

import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Page } from "playwright";

const REPO_ROOT = join(__dirname, "..");
const OUT = join(REPO_ROOT, "runs", "design", "sheet-v11");

const USAGE =
  "usage: npx tsx scripts/render_design_frames.ts <sheet.html> <frame id>…  (e.g. sheet.html 24a 24h 16c); the sheet path may instead come from DESIGN_SHEET";

function parseCommandLine(args: string[]): { sheet: string; ids: string[] } | null {
  const leadingSheet = args.length && /\.html?$/i.test(args[0]) ? args[0] : undefined;
  const ids = leadingSheet ? args.slice(1) : args;
  const sheet = leadingSheet ?? process.env.DESIGN_SHEET;
  return sheet && ids.length ? { sheet: resolve(sheet), ids } : null;
}

async function shoot(page: Page, id: string): Promise<boolean> {
  const card = page.locator(`[id="${id}"] .dv-card`).first();
  if (!(await card.count())) {
    console.error(`FAIL — the sheet has no frame ${id}`);
    return false;
  }
  const box = await card.boundingBox();
  if (!box || box.width < 1 || box.height < 1) {
    console.error(`FAIL — frame ${id} draws nothing`);
    return false;
  }
  const file = join(OUT, `${id}.png`);
  await card.screenshot({ path: file });
  console.log(`${id} ${Math.round(box.width)}x${Math.round(box.height)} ${file}`);
  return true;
}

async function main(args: string[]): Promise<number> {
  const parsed = parseCommandLine(args);
  if (!parsed) {
    console.error(USAGE);
    return 1;
  }
  mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: "chrome" });
  let failed = 0;
  try {
    const page = await browser.newPage({
      viewport: { width: 2200, height: 1400 },
      deviceScaleFactor: 1,
    });
    await page.goto(pathToFileURL(parsed.sheet).href, { waitUntil: "load" });
    // The sheet draws its frames from support.js after load; wait for the cards, not a fixed time.
    await page.waitForFunction(
      () => document.querySelectorAll(".dv-opt .dv-card").length > 0,
      undefined,
      { timeout: 30_000 },
    );
    await page.evaluate(() => document.fonts.ready);
    for (const id of parsed.ids) {
      if (!(await shoot(page, id))) failed++;
    }
  } finally {
    await browser.close();
  }
  return failed ? 1 : 0;
}

main(process.argv.slice(2)).then(
  (code) => process.exit(code),
  (err: unknown) => {
    console.error(err);
    process.exit(1);
  },
);
