// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { Page } from "playwright";
import type { EmittedRecord } from "../flows/flow";

/** Waits until `expression`, a string of script, is truthy in the window. The gate's process
 *  evaluates it every `polling` ms (20 by default). Playwright's string form of `waitForFunction`
 *  runs the string with `eval` inside the page on each poll, which the shipped policy (`script-src
 *  'self'`, no `unsafe-eval`, web/reveal.html) refuses; `evaluate` of the same string is run by the
 *  browser's own protocol and is not. A predicate that throws rejects, as Playwright's does.
 *  `timeout` 0 waits without end, as Playwright's does. */
export async function waitForExpression(
  win: Page,
  expression: string,
  opts: { timeout?: number; polling?: number } = {},
): Promise<unknown> {
  const timeout = opts.timeout ?? 30_000;
  const deadline = timeout === 0 ? Infinity : Date.now() + timeout;
  for (;;) {
    const value = await win.evaluate<unknown>(expression);
    if (value) return value;
    if (Date.now() >= deadline)
      throw new Error(
        `waitForExpression: timeout ${timeout} ms exceeded: ${expression.slice(0, 200)}`,
      );
    await new Promise<void>((resolve) => setTimeout(resolve, opts.polling ?? 20));
  }
}

/** Wait until the shell's view-model is up. */
export async function waitForApp(win: Page, timeout = 30_000): Promise<void> {
  await win.waitForFunction(
    () => (window as unknown as { __vm?: unknown }).__vm != null,
    undefined,
    { timeout },
  );
}

/** After a window reload, wait for pane 1 to reattach `sessionId` by itself. The window keeps the
 * focused pane's session in the URL (`?session=`), and a reload reattaches it: the user's resume
 * path, so a gate checks that path instead of rebinding the pane by hand. */
export async function waitForReattached(win: Page, sessionId: string): Promise<void> {
  await win.waitForFunction(
    (id) => {
      const vm = (
        window as unknown as {
          __vm?: { get(n: number): { snapshot(): { sessionId: string | null } } | null };
        }
      ).__vm;
      return vm?.get(1)?.snapshot().sessionId === id;
    },
    sessionId,
    { timeout: 15_000 },
  );
}

/** The controller signals the renderer emitted so far, in order. */
export async function observedSignals(win: Page): Promise<EmittedRecord[]> {
  return win.evaluate(() => {
    const buf =
      (window as unknown as { __vmSignals?: { name: string; payload: Record<string, unknown> }[] })
        .__vmSignals ?? [];
    return buf.map((s) => ({ tag: s.name, payload: s.payload }));
  });
}

/** Resolve once the page has drawn a frame after the current one (UI sprint 162). A key handler
 * that sets state is drawn by the next frame; a fixed sleep read state before the draw when the
 * machine was busy (left_folds_workspace read the folder row still lit after ↓). */
export async function settled(win: Page): Promise<void> {
  await win.evaluate(
    "new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))))",
  );
}

const EXPAND_EVERY_TOOL_CARD = [
  "(function () {",
  "  var store = window.__substrateToolOutputMode;",
  "  if (!store) return;",
  "  var generation = (store.state.generation || 0) + 1;",
  '  store.state = { mode: "expanded", generation: generation };',
  "  store.listeners.forEach(function (listener) { listener(); });",
  "})()",
].join("\n");

export async function renderEveryTranscriptRow(win: Page): Promise<void> {
  await win.evaluate("window.__noTranscriptWindowing = true");
}

export async function expandEveryToolCard(win: Page): Promise<void> {
  await win.evaluate(EXPAND_EVERY_TOOL_CARD);
}

export async function changeSettings(win: Page, patch: Record<string, unknown>): Promise<void> {
  await win.evaluate(`globalThis.__substrateSettings?.set(${JSON.stringify(patch)})`);
}

export async function untilSettled<T>(
  win: Page,
  what: string,
  read: () => Promise<T> | T,
  ok: (value: T) => boolean,
  milliseconds = 15_000,
): Promise<T> {
  const deadline = Date.now() + milliseconds;
  let value = await read();
  while (!ok(value) && Date.now() < deadline) {
    await settled(win);
    value = await read();
  }
  if (!ok(value)) throw new Error(`${what}: ${JSON.stringify(value)}`);
  return value;
}

export interface EditorSnapshot {
  active: string | null;
  tabs: string[];
  caretLine: number;
  leftTab: string;
  unsaved: string[];
  mode: string | null;
}

export function editorSnapshot(win: Page): Promise<EditorSnapshot> {
  return win.evaluate(
    [
      "(function () {",
      "var s = globalThis.__substrateEditor.getSnapshot();",
      "return { active: s.active, tabs: s.tabs, caretLine: s.caretLine,",
      "leftTab: s.leftTab, unsaved: s.unsaved.slice(), mode: s.mode }; })()",
    ].join(" "),
  );
}

export async function activeTab(win: Page): Promise<string | null> {
  return (await editorSnapshot(win)).active;
}

export async function unsavedBuffers(win: Page): Promise<string[]> {
  return (await editorSnapshot(win)).unsaved;
}

export function findOpen(win: Page): Promise<boolean> {
  return win.evaluate("globalThis.__substrateFind.getSnapshot().open");
}

export async function clearStreamState(win: Page): Promise<void> {
  await win.evaluate(
    "globalThis.__substrateStream.set({ envelopes: null, topology: null, language: null }); 0",
  );
}

export async function setLanguageDeadline(win: Page, deadline: number | null): Promise<void> {
  await win.evaluate(`window.__routeDeadlines.language = ${String(deadline)}`);
}

export function vmTapeScript(since: number, tags: string[]): string {
  return [
    `(window.__vmTape || []).forEach(function (e) { if (e.at >= ${since}`,
    `&& ${JSON.stringify(tags)}.indexOf(e.tag) >= 0) out.tape.push({ paneId: e.paneId,`,
    "tag: e.tag, at: e.at, payload: e.payload }); });",
  ].join(" ");
}

export function vmTapeStartingWith(win: Page, prefix: string): Promise<{ tag: string }[]> {
  return win.evaluate(
    (start) =>
      (window as unknown as { __vmTape: { tag: string }[] }).__vmTape.filter((entry) =>
        entry.tag.startsWith(start),
      ),
    prefix,
  );
}

export function windowLinkObserverOf(target: object): unknown {
  return (target as { __windowLinkObserver?: unknown }).__windowLinkObserver;
}
