// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The reveal's visible timing end-to-end: the single-timeline ordering (sprint 04), the three
// display policies (sprint 05), and pause/jump-to-live (sprint 07), driven through the real render
// and rAF.
//
// Steps: bind pane 1 (deterministic); per scenario open a fresh turn so a park boundary separates
// it, set a slow word rate (3 w/s) and the policy under test, then inject a one-word ModelThinking
// seed, let it render so the reveal cursor starts small, and append the rest of the thinking plus a
// ModelReplyFragment (no terminal ModelReply, so the tail stays live and meters) through
// window.__vm.get(1).fold.handleEnvelope. A row's revealed length is its textContent minus its role
// glyph, the row found by the last ✎ (thinking) or ◆ (model) glyph span under the terminal mount.
// Assertions are relative: under strict the reply holds at 0 while the thinking fills and grows
// only once it is full; under realtime both rows reach the arrived total within a short wait; under
// offset the revealed total stays within revealOffsetCap of the arrived total; ⌘. freezes the
// revealed length across ~600 ms and a second ⌘. resumes it; ⌘⇧. jumps it to the arrived total at
// once.

import { _electron as electron, type Page } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { settled, waitForApp, waitForExpression } from "../library/window_reading";

const THINK_TEXT = Array.from({ length: 18 }, (_, i) => `k${i}`).join(" ");
const REPLY_TEXT = Array.from({ length: 8 }, (_, i) => `v${i}`).join(" ");
const THINK_SEED = THINK_TEXT.split(" ")[0];
const THINK_FILL = THINK_TEXT.slice(THINK_SEED.length);
const ARRIVED = THINK_TEXT.length + REPLY_TEXT.length;
const OFFSET_CAP = 12;

const MOUNT = `document.querySelector('[data-vm-transcript-mount="terminal"]')`;
const len = (glyph: string): string => `(() => {
  const root = ${MOUNT};
  if (!root) return -1;
  const gs = Array.from(root.querySelectorAll("span")).filter((s) => s.textContent === ${JSON.stringify(glyph)});
  const g = gs[gs.length - 1];
  if (!g || !g.parentElement) return -1;
  return g.parentElement.textContent.length - g.textContent.length;
})()`;
const THINK = len("✎");
const REPLY = len("◆");
const TOTAL = `((${THINK}) + (${REPLY}))`;

let nextSeq = 800000;
const num = (win: Page, expr: string): Promise<number> => win.evaluate<number>(expr);
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

interface Frame {
  kind: "ModelThinking" | "ModelReplyFragment";
  turn: number;
  chunk: string;
  offset: number;
  eof: boolean;
}

async function inject(win: Page, frames: Frame[]): Promise<void> {
  const envs = frames.map((f) => ({
    seq: ++nextSeq,
    kind: f.kind,
    payload: { turn_index: f.turn, step: 0, chunk: f.chunk, offset: f.offset, eof: f.eof },
  }));
  const body = envs.map((e) => `c.fold.handleEnvelope(sid, ${JSON.stringify(e)});`).join(" ");
  await win.evaluate(
    `(() => { const c = window.__vm.get(1); const sid = c.snapshot().sessionId; ${body} })()`,
  );
}

async function setReveal(win: Page, patch: Record<string, unknown>): Promise<void> {
  await win.evaluate(`globalThis.__substrateSettings.set(${JSON.stringify(patch)})`);
}

async function freshTurn(win: Page, text: string): Promise<void> {
  const before = await num(win, `window.__vm.get(1).snapshot().transcript.length`);
  await win.evaluate(`window.__vm.get(1).input.sendTurn(${JSON.stringify(text)})`);
  await waitForExpression(
    win,
    `(() => { const t = window.__vm.get(1).snapshot().transcript; return t.length > ${before} && !!t[t.length - 1] && t[t.length - 1].role === "park"; })()`,
    { timeout: 30_000 },
  );
  await settled(win);
}

async function seedAndFill(win: Page, turn: number): Promise<void> {
  await inject(win, [{ kind: "ModelThinking", turn, chunk: THINK_SEED, offset: 0, eof: false }]);
  await settled(win);
  await inject(win, [
    { kind: "ModelThinking", turn, chunk: THINK_FILL, offset: THINK_SEED.length, eof: true },
    { kind: "ModelReplyFragment", turn, chunk: REPLY_TEXT, offset: 0, eof: true },
  ]);
  await settled(win);
}

async function ordering(win: Page): Promise<string> {
  await freshTurn(win, "gate ordering");
  await setReveal(win, {
    revealPolicy: "strict",
    revealRate: 3,
    revealRateThinking: 3,
    revealUnit: "word",
  });
  await seedAndFill(win, 1);
  await waitForExpression(win, `(${THINK}) >= 2`, { timeout: 15_000 });
  const held = await num(win, REPLY);
  if (held !== 0)
    throw new Error(
      `ordering: reply showed ${held} chars while the thinking row was still filling, expected 0`,
    );
  await waitForExpression(win, `(${REPLY}) > 0`, { timeout: 40_000 });
  const atStart = await num(win, THINK);
  await sleep(400);
  const later = await num(win, THINK);
  if (atStart !== later)
    throw new Error(
      `ordering: the thinking row grew from ${atStart} to ${later} chars after the reply began — not a single timeline`,
    );
  if (atStart !== THINK_TEXT.length)
    throw new Error(
      `ordering: the reply began with the thinking row at ${atStart} chars, not its full ${THINK_TEXT.length}`,
    );
  return `ordering: reply held at 0 until the thinking row filled to ${atStart} chars, then grew`;
}

async function policies(win: Page): Promise<string> {
  await freshTurn(win, "gate realtime");
  await setReveal(win, {
    revealPolicy: "realtime",
    revealRate: 3,
    revealRateThinking: 3,
    revealUnit: "word",
  });
  await seedAndFill(win, 2);
  await waitForExpression(win, `(${TOTAL}) === ${ARRIVED}`, { timeout: 4_000 }).catch(async () => {
    throw new Error(
      `policies/realtime: the rows did not reach the arrived ${ARRIVED} chars within the wait (total ${await num(win, TOTAL)}) — real-time metered`,
    );
  });
  if ((await num(win, REPLY)) <= 0)
    throw new Error("policies/realtime: the reply row is empty under real-time");

  await freshTurn(win, "gate strict");
  await setReveal(win, {
    revealPolicy: "strict",
    revealRate: 3,
    revealRateThinking: 3,
    revealUnit: "word",
  });
  await seedAndFill(win, 3);
  await waitForExpression(win, `(${THINK}) >= 2`, { timeout: 15_000 });
  const strictReply = await num(win, REPLY);
  if (strictReply !== 0)
    throw new Error(
      `policies/strict: reply showed ${strictReply} chars shortly after injection, expected 0 (metering)`,
    );
  const strictTotal = await num(win, TOTAL);
  if (!(strictTotal < ARRIVED))
    throw new Error(
      `policies/strict: revealed ${strictTotal} already at the arrived ${ARRIVED} — not metering`,
    );

  await freshTurn(win, "gate offset");
  await setReveal(win, {
    revealPolicy: "offset",
    revealOffsetCap: OFFSET_CAP,
    revealRate: 3,
    revealRateThinking: 3,
    revealUnit: "word",
  });
  await seedAndFill(win, 4);
  const within = async (label: string): Promise<number> => {
    const t = await num(win, TOTAL);
    if (t > ARRIVED)
      throw new Error(`policies/offset ${label}: revealed ${t} exceeds the arrived ${ARRIVED}`);
    if (t < ARRIVED - OFFSET_CAP)
      throw new Error(
        `policies/offset ${label}: revealed ${t} fell more than the cap ${OFFSET_CAP} behind the arrived ${ARRIVED}`,
      );
    return t;
  };
  const o1 = await within("t0");
  await sleep(300);
  const o2 = await within("t1");
  return `policies: real-time full at ${ARRIVED}; strict reply 0 with total ${strictTotal}/${ARRIVED}; offset within cap ${OFFSET_CAP} (${o1} then ${o2} of ${ARRIVED})`;
}

async function pauseJump(win: Page): Promise<string> {
  await freshTurn(win, "gate pause");
  await setReveal(win, {
    revealPolicy: "strict",
    revealRate: 3,
    revealRateThinking: 3,
    revealUnit: "word",
  });
  await seedAndFill(win, 5);
  await waitForExpression(win, `(${THINK}) >= 6 && (${TOTAL}) < ${ARRIVED}`, { timeout: 15_000 });
  await win.keyboard.press("Meta+.");
  await settled(win);
  const frozen = await num(win, TOTAL);
  await sleep(600);
  const after = await num(win, TOTAL);
  if (after !== frozen)
    throw new Error(
      `pause: revealed grew from ${frozen} to ${after} chars across 600 ms while paused`,
    );
  await win.keyboard.press("Meta+.");
  await settled(win);
  await waitForExpression(win, `(${TOTAL}) > ${frozen}`, { timeout: 15_000 }).catch(async () => {
    throw new Error(
      `pause: revealed stayed at ${await num(win, TOTAL)} after a second ⌘. — did not resume`,
    );
  });

  await freshTurn(win, "gate jump");
  await setReveal(win, {
    revealPolicy: "strict",
    revealRate: 3,
    revealRateThinking: 3,
    revealUnit: "word",
  });
  await seedAndFill(win, 6);
  await waitForExpression(win, `(${THINK}) >= 6 && (${TOTAL}) < ${ARRIVED}`, { timeout: 15_000 });
  const beforeJump = await num(win, TOTAL);
  await win.keyboard.press("Meta+Shift+.");
  await waitForExpression(win, `(${TOTAL}) === ${ARRIVED}`, { timeout: 4_000 }).catch(async () => {
    throw new Error(
      `jump: revealed reached ${await num(win, TOTAL)} after ⌘⇧., not the arrived ${ARRIVED}`,
    );
  });
  return `pause: frozen at ${frozen} across 600 ms, resumed; jump: ${beforeJump} jumped to the arrived ${ARRIVED}`;
}

async function main(): Promise<void> {
  const launch = launchArgs();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  const seen: string[] = [];
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await bindPaneAsUser(win);
    seen.push(await ordering(win));
    seen.push(await policies(win));
    seen.push(await pauseJump(win));
    console.log(`reveal_timing: ok — ${seen.join("; ")}`);
    code = 0;
  } catch (e) {
    console.error(
      `reveal_timing: FAIL — ${(e as Error).message}; passed: ${seen.join("; ") || "none"}`,
    );
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup({ keep: code !== 0 });
  }
  process.exit(code);
}

void main();
