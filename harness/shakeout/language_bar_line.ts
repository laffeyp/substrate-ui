// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The bar line names its settings and carries language shifts (UI sprint 172; design sheet 22b).
//
// The deterministic driver's replies never vary, so the drift detector never fires on them in a
// gate; tests/test_language_shift_route_172.py proves a reply-side shift reaches the route with a
// scripted driver. Here the gate adds one shift to every response of the language route (stated in
// the output), so each of the app's own refreshes carries it, and reads how the bar draws it and
// what each command does. The shift is added to the route's answer at the daemon's socket (a stub
// on library/daemon_relay.ts `watchDaemon`, sprint 704: since cards 681 to 691 the window host
// makes the request, so a page route never fired):
//   1. two turns, the shift on the first turn's reply: "length normal words ↑", its hover the
//      shift's note;
//   2. /language off hides it, and the line ends "· guidance <level> · length normal · tone neutral
//      · handoff normal" (UI sprint 184 added handoff, which has no shifts);
//   3. /language on shows it, /language clear hides it;
//   4. /language opens the meta view on the language lens with turn 0, the shift's turn, selected
//      (with no selection the lens would show the last turn, t1), and window-1.jsonl holds that
//      selection as SEQ_SELECTED how language_open at the shift's source seq, in pane 1 (v0.24).

import { _electron as electron } from "playwright";
import type { Page } from "playwright";
import { Signal, SeqSelectedHow } from "../../src/renderer/vocabulary/signals.gen";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { settled, waitForApp, waitForExpression } from "../library/window_reading";
import { windowRecords } from "../library/trace_reading";
import { watchDaemon } from "../library/daemon_relay";

const BAR = `(document.querySelector('[data-pane="1"] [data-session-bar-line]')?.textContent || "").replace(/\\s+/g, " ").trim()`;

async function type(win: Page, text: string): Promise<void> {
  const bar = win.locator('[data-pane="1"] [data-input-bar]').first();
  await bar.click();
  await bar.fill(text);
  await win.keyboard.press("Enter");
  await settled(win);
}

async function main(): Promise<void> {
  const launch = launchArgs();
  const relay = watchDaemon(launch, "language_bar_line");
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await bindPaneAsUser(win);
    relay.stub({
      path: /^\/api\/session\/[^/]+\/language$/,
      answer: async (_call, daemon) => {
        const answer = await daemon();
        const v = JSON.parse(answer.body.toString("utf8")) as {
          lines?: { stream: string; turn: number; seq: number }[];
          shifts?: unknown[];
        };
        const reply = (v?.lines || []).find((l) => l.stream === "model" && l.turn === 0);
        if (reply)
          v.shifts = [
            {
              seq: reply.seq + 1,
              turn: 0,
              stream: "model",
              measure: "words",
              direction: "up",
              source_seq: reply.seq,
            },
          ];
        return { ...answer, json: v };
      },
    });
    await type(win, "one");
    await waitForExpression(win, `/returned/.test(${BAR})`, { timeout: 20_000 });
    await type(win, "two");
    await waitForExpression(
      win,
      `/returned/.test(${BAR}) && (window.__vm.get(1).snapshot().language?.lines || []).some((l) => l.stream === "model" && l.turn === 1) && window.__vm.get(1).snapshot().language.shifts.length === 1`,
      { timeout: 20_000 },
    );
    await settled(win);
    const shifted = (await win.evaluate(BAR)) as string;
    if (!shifted.endsWith("length normal words ↑ · tone neutral · handoff normal · think auto"))
      throw new Error(`the shift is not after length: ${JSON.stringify(shifted)}`);
    const title = await win.evaluate(
      `document.querySelector('[data-pane="1"] [data-lang-shift="words ↑"]')?.getAttribute("title")`,
    );
    if (title !== "words up, flagged at turn 0. Length is normal.")
      throw new Error(`the shift's hover reads ${JSON.stringify(title)}`);

    await type(win, "/language off");
    const plain = (await win.evaluate(BAR)) as string;
    if (
      !/ · guidance \S+ · length normal · tone neutral · handoff normal · think auto$/.test(plain)
    )
      throw new Error(
        `with /language off the line does not end with its named settings: ${JSON.stringify(plain)}`,
      );
    await type(win, "/language on");
    if (!((await win.evaluate(BAR)) as string).includes("words ↑"))
      throw new Error("/language on did not bring the shift back");
    await type(win, "/language clear");
    if (((await win.evaluate(BAR)) as string).includes("words ↑"))
      throw new Error("/language clear left the shift on the line");

    await type(win, "/language");
    await waitForExpression(
      win,
      `Array.from(document.querySelectorAll('[data-lang]')).some((e) => e.getClientRects().length)`,
      { timeout: 10_000 },
    ).catch(() => {
      throw new Error("/language did not open the language lens");
    });
    const label = await win.evaluate(
      `Array.from(document.querySelectorAll('[data-lang-readout-label]')).filter((e) => e.getClientRects().length).map((e) => (e.textContent || "").trim())[0]`,
    );
    if (label !== "t0") {
      await new Promise((r) => setTimeout(r, 500));
      const later = await win.evaluate(
        `Array.from(document.querySelectorAll('[data-lang-readout-label]')).filter((e) => e.getClientRects().length).map((e) => (e.textContent || "").trim())[0]`,
      );
      const snap = await win.evaluate(
        `JSON.stringify({ tick: window.__vm.get(1).snapshot().languageOpenTick, shifts: window.__vm.get(1).snapshot().language?.shifts })`,
      );
      throw new Error(
        `/language opened the lens on ${JSON.stringify(label)} (${JSON.stringify(later)} 500 ms later), not the shift's turn t0; ${snap}`,
      );
    }
    const shiftSeq = (await win.evaluate(
      `window.__vm.get(1).snapshot().language.shifts[0].source_seq`,
    )) as number;
    await app.close();
    const opened = windowRecords(launch).filter(
      (r) =>
        r.name === String(Signal.SEQ_SELECTED) &&
        r.payload.how === String(SeqSelectedHow.LANGUAGE_OPEN),
    );
    if (opened.length !== 1 || opened[0].payload.seq !== shiftSeq || opened[0].pane_id !== 1) {
      throw new Error(
        `/language's selection in window-1.jsonl: ${JSON.stringify(opened.map((r) => [r.pane_id, r.payload]))}, expected one at seq ${shiftSeq} in pane 1`,
      );
    }
    console.log(
      `language_bar_line: ok — ${JSON.stringify(plain.slice(plain.indexOf("guidance")))}; a words shift added to the route read "length normal words ↑" with its note; off/on/clear did; /language opened the lens on t0, the shift's turn, written as SEQ_SELECTED language_open seq ${shiftSeq}`,
    );
    code = 0;
  } catch (e) {
    console.error(`language_bar_line: FAIL — ${(e as Error).message}`);
  } finally {
    await app.close().catch(() => undefined);
    relay.stop();
    launch.cleanup();
  }
  process.exit(code);
}

main();
