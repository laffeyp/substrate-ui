// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// ⌘F in the transcript steps through its matches (sprint 745): ⌘F and Edit ▸ Find focus the find
// box with its text selected; a typed query and each ↓ or ↑ centre the current matching line, and
// the count says which; every matching line carries a light mark and the current one a stronger.
//
// Steps: bind pane 1 (deterministic); send three messages holding one word, with long messages
// between them so the matches are screens apart; from the input bar press ⌘F and type the word
// with no click; press ↓, ↓, ↓ and ↑, reading the count and the marked line each time; from the
// input bar press ⌘F and type over the query; again with Edit ▸ Find; with the windowing off, read
// all three marks and their colours; press Escape.

import { _electron as electron } from "playwright";
import type { Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { clickMenuItem } from "../library/main_process_driving";
import { waitForApp } from "../library/window_reading";

type Vm = {
  get(id: number): { snapshot(): { transcript: { role: string; text?: string }[] } } | null;
};

const WORD = "pineapplequartz";
const FILLER = "a long line of other words that fills the screen ".repeat(30);
const BETWEEN = 5;
const LIGHT = "rgba(130, 165, 200, 0.22)";
const STRONG = "rgba(130, 165, 200, 0.5)";

async function modelRows(win: Page): Promise<number> {
  return win.evaluate(
    () =>
      (window as unknown as { __vm: Vm }).__vm
        .get(1)!
        .snapshot()
        .transcript.filter((row) => row.role === "model").length,
  );
}

async function send(win: Page, text: string): Promise<void> {
  const before = await modelRows(win);
  const bar = win.locator('[data-pane="1"] [data-input-bar]').first();
  await bar.click();
  await bar.fill(text);
  await win.keyboard.press("Enter");
  await win.waitForFunction(
    (held) =>
      (window as unknown as { __vm: Vm }).__vm
        .get(1)!
        .snapshot()
        .transcript.filter((row) => row.role === "model").length > held,
    before,
    { timeout: 20_000 },
  );
}

async function shown(win: Page): Promise<{
  marked: number;
  text: string;
  onScreen: boolean;
  offCentre: number;
}> {
  return win.evaluate(() => {
    const marked = Array.from(
      document.querySelectorAll<HTMLElement>('[data-find-line="current"]'),
    ).filter((row) => row.getClientRects().length > 0);
    const none = { marked: marked.length, text: "", onScreen: false, offCentre: -1 };
    if (marked.length !== 1) return none;
    let scroller = marked[0].parentElement;
    while (scroller && !["auto", "scroll"].includes(getComputedStyle(scroller).overflowY))
      scroller = scroller.parentElement;
    if (!scroller) return none;
    const line = marked[0].getBoundingClientRect();
    const view = scroller.getBoundingClientRect();
    return {
      marked: 1,
      text: marked[0].textContent ?? "",
      onScreen: line.top >= view.top && line.bottom <= view.bottom,
      offCentre: Math.abs((line.top + line.bottom) / 2 - (view.top + view.bottom) / 2),
    };
  });
}

async function countRead(win: Page): Promise<string> {
  const count = win.locator("text=/^\\d+ of \\d+$/").filter({ visible: true }).first();
  await count.waitFor({ timeout: 5_000 });
  return (await count.textContent())?.trim() ?? "";
}

async function marks(win: Page): Promise<{ mark: string; word: string; colour: string }[]> {
  return win.evaluate(
    (word) =>
      Array.from(document.querySelectorAll<HTMLElement>("[data-find-line]")).map((row) => ({
        mark: row.dataset.findLine ?? "",
        word: (row.textContent ?? "").split(word)[1]?.trim() ?? "",
        colour: getComputedStyle(row).backgroundColor,
      })),
    WORD,
  );
}

async function expectLine(win: Page, after: string, count: string, word: string): Promise<number> {
  const until = Date.now() + 5_000;
  for (;;) {
    const read = await countRead(win);
    const line = await shown(win);
    if (read === count && line.text.includes(`${WORD} ${word}`) && line.onScreen) {
      await win.waitForTimeout(400);
      const held = await shown(win);
      if (!held.onScreen || !held.text.includes(`${WORD} ${word}`))
        throw new Error(`after ${after} the ${word} line did not stay on screen`);
      return held.offCentre;
    }
    if (Date.now() > until)
      throw new Error(
        `after ${after} wanted ${count} on the ${word} line; the bar reads ${JSON.stringify(read)}, ` +
          `${line.marked} lines are marked, the marked one holds ${JSON.stringify(line.text.slice(0, 40))}, ` +
          `on screen ${line.onScreen}`,
      );
    await win.waitForTimeout(50);
  }
}

async function expectStep(win: Page, key: string, count: string, word: string): Promise<number> {
  await win.keyboard.press(key);
  return expectLine(win, key, count, word);
}

async function typeInFind(win: Page, how: string, text: string): Promise<void> {
  await win.keyboard.type(text);
  const box = win.locator('input[placeholder="find in transcript"]').first();
  const held = await box.inputValue({ timeout: 5_000 });
  if (held !== text)
    throw new Error(`after ${how} and typing, the find box holds ${JSON.stringify(held)}`);
}

async function main(): Promise<void> {
  const launch = launchArgs();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await bindPaneAsUser(win);
    for (const [at, word] of ["first", "second", "third"].entries()) {
      if (at > 0) for (let turn = 0; turn < BETWEEN; turn++) await send(win, FILLER);
      await send(win, `${WORD} ${word}`);
    }
    const holding = await win.evaluate(
      (word) =>
        (window as unknown as { __vm: Vm }).__vm
          .get(1)!
          .snapshot()
          .transcript.filter((row) => String(row.text || "").includes(word)).length,
      WORD,
    );
    if (holding !== 3) throw new Error(`the transcript holds ${holding} rows with ${WORD}, not 3`);

    const bar = win.locator('[data-pane="1"] [data-input-bar]').first();
    const box = win.locator('input[placeholder="find in transcript"]').first();
    await bar.click();
    await win.keyboard.press("Meta+f");
    await typeInFind(win, "⌘F", WORD);
    await expectLine(win, "typing the word", "1 of 3", "first");

    const offCentre = await expectStep(win, "ArrowDown", "2 of 3", "second");
    if (offCentre > 5) throw new Error(`the second line is ${offCentre}px off the centre`);
    await expectStep(win, "ArrowDown", "3 of 3", "third");
    await expectStep(win, "ArrowDown", "1 of 3", "first");
    await expectStep(win, "ArrowUp", "3 of 3", "third");

    await bar.click();
    await win.keyboard.press("Meta+f");
    await typeInFind(win, "⌘F again", `${WORD} second`);
    const typed = await expectLine(win, "typing over the query", "1 of 1", "second");
    if (typed > 5) throw new Error(`a typed query left its line ${typed}px off the centre`);

    await bar.click();
    await clickMenuItem(app, "menu-toggle-find");
    await win.waitForFunction(() => document.activeElement?.tagName === "INPUT", undefined, {
      timeout: 5_000,
    });
    await typeInFind(win, "Edit ▸ Find", WORD);
    await expectLine(win, "Edit ▸ Find", "1 of 3", "first");

    await win.evaluate(() => {
      (window as unknown as { __noTranscriptWindowing: boolean }).__noTranscriptWindowing = true;
    });
    await expectStep(win, "ArrowDown", "2 of 3", "second");
    const read = JSON.stringify(await marks(win));
    const want = JSON.stringify([
      { mark: "match", word: "first", colour: LIGHT },
      { mark: "current", word: "second", colour: STRONG },
      { mark: "match", word: "third", colour: LIGHT },
    ]);
    if (read !== want) throw new Error(`the marked lines read ${read}`);

    await win.keyboard.press("Escape");
    await box.waitFor({ state: "hidden", timeout: 5_000 });
    const after = await marks(win);
    if (after.length !== 0) throw new Error(`after Escape ${after.length} lines are still marked`);
    console.log(
      `find_steps: ok — typed: 1 of 3; ↓ 2 of 3 (${offCentre}px off centre), 3 of 3, 1 of 3; ↑ 3 of 3; ` +
        `⌘F typed over: 1 of 1 (${typed}px); Edit ▸ Find; two light marks, one strong; closed`,
    );
    code = 0;
  } catch (error) {
    console.error(`find_steps: FAIL — ${(error as Error).message}`);
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup();
  }
  process.exit(code);
}

void main();
