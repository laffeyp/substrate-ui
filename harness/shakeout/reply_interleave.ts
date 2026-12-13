// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// End-to-end: a harness turn that streams text, calls a tool, streams more text, calls a tool, and
// streams a last line must render as three separate model rows interleaved with the two tool rows —
// not one row that swallows the others. Reproduces the fold bug where every step-0 reply segment
// collapsed into the first row and the terminal ModelReply overwrote it with only the last segment.
// Injects the sequence through the live controller (window.__vm.get(1).fold.handleEnvelope) and
// reads the rendered rows by their role glyph (◆ model, ⚙ tool) under the terminal mount.

import { _electron as electron } from "playwright";
import type { Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { settled, waitForApp, waitForExpression } from "../library/window_reading";

const MOUNT = `document.querySelector('[data-vm-transcript-mount="terminal"]')`;
const TURN = 7;
let nextSeq = 800000;

async function feed(win: Page, kind: string, payload: Record<string, unknown>): Promise<void> {
  const env = { seq: ++nextSeq, kind, payload, t: Math.floor(Date.now() / 1000) };
  await win.evaluate(
    `(() => { const c = window.__vm.get(1); c.fold.handleEnvelope(c.snapshot().sessionId, ${JSON.stringify(env)}); })()`,
  );
  await settled(win);
}

const modelRows = (win: Page): Promise<string[]> =>
  win.evaluate<string[]>(`(() => {
  const root = ${MOUNT};
  if (!root) return [];
  return Array.from(root.querySelectorAll("span"))
    .filter((s) => s.textContent === "◆" && s.parentElement)
    .map((s) => s.parentElement.textContent.slice(s.textContent.length));
})()`);

const toolCount = (win: Page): Promise<number> =>
  win.evaluate<number>(`(() => {
  const root = ${MOUNT};
  if (!root) return 0;
  return Array.from(root.querySelectorAll("span")).filter((s) => s.textContent === "⚙").length;
})()`);

async function main(): Promise<void> {
  const launch = launchArgs();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await bindPaneAsUser(win);
    await win.evaluate(`window.__vm.get(1).input.sendTurn("open")`);
    await waitForExpression(
      win,
      `window.__vm.get(1).snapshot().transcript.some((r) => r.role === "park")`,
      { timeout: 30_000 },
    );
    await settled(win);

    const frag = (chunk: string, offset: number, eof: boolean) =>
      feed(win, "ModelReplyFragment", { chunk, offset, eof, turn_index: TURN, step: 0 });
    const tool = (callId: string) =>
      feed(win, "HarnessToolCall", { tool: "Bash", call_id: callId, args: { cmd: "ls" }, step: 0 });
    const result = (callId: string) =>
      feed(win, "HarnessToolResult", { call_id: callId, ok: true, output: "ok" });

    await frag("SEG-A", 0, false);
    await frag("", 5, true);
    await tool("c0");
    await result("c0");
    await frag("SEG-B", 5, false);
    await frag("", 10, true);
    await tool("c1");
    await result("c1");
    await frag("SEG-C", 10, false);
    await frag("", 15, true);
    await feed(win, "ModelReply", {
      text: "SEG-C",
      stop_reason: "end_turn",
      usage: {},
      turn_index: TURN,
      step: 0,
    });

    const rows = await modelRows(win);
    const segs = rows.filter((t) => t.startsWith("SEG-"));
    if (segs.length !== 3)
      throw new Error(
        `expected three model rows (SEG-A, SEG-B, SEG-C); got ${segs.length}: ${JSON.stringify(segs)}`,
      );
    if (!(segs[0] === "SEG-A" && segs[1] === "SEG-B" && segs[2] === "SEG-C")) {
      throw new Error(`model rows out of order or overwritten: ${JSON.stringify(segs)}`);
    }
    const tools = await toolCount(win);
    if (tools < 2)
      throw new Error(
        `expected the two tool rows between the segments; found ${tools} tool glyphs`,
      );
    console.log(
      `reply_interleave: ok — three model rows SEG-A/SEG-B/SEG-C in order, ${tools} tool rows between them, none overwritten`,
    );
    code = 0;
  } catch (e) {
    console.error(`reply_interleave: FAIL — ${(e as Error).message}`);
  } finally {
    launch.cleanup({ keep: code !== 0 });
    await app.close().catch(() => undefined);
  }
  process.exit(code);
}

void main();
