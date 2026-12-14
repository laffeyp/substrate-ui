// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Shared record constructors, checker access, and fixtures for the invariant specs.

import assert from "node:assert";
import { createRequire } from "node:module";

export type Rec = {
  process: string;
  window_id: number | null;
  pane_id?: number | null;
  name: string;
  payload?: Record<string, unknown>;
};
export type Broken = {
  rule: string;
  window_id: number | null;
  context: { state: Record<string, unknown>; recent: Rec[] };
};
export const { createChecker, RECENT } = createRequire(__filename)("../invariants/checker.ts") as {
  createChecker: () => { see: (r: Rec) => Broken[] };
  RECENT: number;
};

export const main = (name: string, payload: Record<string, unknown> = {}): Rec => ({
  process: "main",
  window_id: null,
  name,
  payload,
});
export const srv = (name: string, payload: Record<string, unknown> = {}): Rec => ({
  process: "server",
  window_id: null,
  name,
  payload,
});
export const win = (
  name: string,
  payload: Record<string, unknown> = {},
  pane: number | null = 1,
  windowId = 1,
): Rec => ({ process: "window", window_id: windowId, pane_id: pane, name, payload });

export function started() {
  const c = createChecker();
  assert.deepStrictEqual(c.see(main("APP_BOOTED")), []);
  assert.deepStrictEqual(c.see(win("WINDOW_BOOTED", { vocab_version: "0.20" }, null)), []);
  assert.deepStrictEqual(c.see(srv("SERVER_STARTED", { port: 1 })), []);
  return c;
}
export const picked = (pane = 1): Rec[] => [
  win("PANE_OPENED", { pane_id: pane, cause: "start" }, pane),
  win(
    "PICKER_FOLDER_ARMED",
    { pane_id: pane, workspace: null, is_default: true, source: "row" },
    pane,
  ),
  win("PICKER_LINE_ENTERED", { pane_id: pane, line: "guidance", cause: "picked" }, pane),
  win("PICKER_LINE_ENTERED", { pane_id: pane, line: "length", cause: "picked" }, pane),
  win("PICKER_LINE_ENTERED", { pane_id: pane, line: "tone", cause: "picked" }, pane),
  win("PICKER_COMMITTED", { pane_id: pane, workspace: null, is_default: true }, pane),
  win("SESSION_OPEN_REQUESTED", { driver: "deterministic", workspace: null, bundle: null }, pane),
  srv("SESSION_CREATED", { session_id: "s1", driver: "deterministic", workspace_shape: "sandbox" }),
  win("SESSION_OPEN_ACKED", { session_id: "s1", name: null, driver: "deterministic" }, pane),
  win("PANE_BOUND", { pane_id: pane, binding: "session", how: "picker", session_id: "s1" }, pane),
];

export function broken(c: { see: (r: Rec) => Broken[] }, recs: Rec[]): Broken[] {
  return recs.flatMap((r) => c.see(r));
}

export function clocked() {
  let t = 0;
  const c = (
    createRequire(__filename)("../invariants/checker.ts") as {
      createChecker: (now: () => number) => { see: (r: Rec) => Broken[]; tick: () => Broken[] };
    }
  ).createChecker(() => t);
  c.see(main("APP_BOOTED"));
  c.see(win("WINDOW_BOOTED", { vocab_version: "0.21" }, null));
  c.see(srv("SERVER_STARTED", { port: 1 }));
  return {
    c,
    at: (ms: number) => {
      t = ms;
    },
  };
}
