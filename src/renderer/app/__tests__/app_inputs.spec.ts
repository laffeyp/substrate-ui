// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the window's React root draws from the pane snapshots
// (src/renderer/app/derive/app_inputs.ts, sprint 531, W9).
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { appInputs, sameAppInputs, type PaneRef } from "../derive/app_inputs";
import type { PaneView } from "../../controller/pane_view";
import type { RecordEnvelope } from "../../controller/record_view/record_types";
import { PaneDrawnConnection } from "../../vocabulary/signals.gen";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";

const base: PaneView = {
  sessionId: null,
  sessionName: null,
  driver: null,
  toolsWithheld: null,
  bundleSlug: null,
  length: null,
  tone: null,
  handoff: null,
  think: null,
  reasoningEffort: null,
  workspacePath: null,
  workspaceShape: null,
  turnIndex: 0,
  nextTurnIndex: 0,
  recordTurnIndex: 0,
  transcript: [],
  parkReason: null,
  turnFailure: null,
  backgroundTasks: [],
  runs: [],
  viewOnly: null,
  language: null,
  languageOff: false,
  languageEnabled: true,
  languageClearedSeq: 0,
  languageOpenTick: 0,
  endedReason: null,
  driverRoster: [],
  driverDefault: null,
  driverGroups: [],
  cliVersions: null,
  reasoningLevels: {},
  driverVersion: {},
  liveSessions: [],
  recentWorkspaces: [],
  bundleRoster: [],
  connection: PaneDrawnConnection.IDLE,
  lastError: null,
  topologyGraph: null,
  rawEnvelopes: [],
  progressByCallId: {},
  envelopeCount: 0,
  workspaceChangeCount: 0,
  resultByCallId: {},
  envelopesVersion: 0,
  transcriptVersion: 0,
  progressVersion: 0,
  resultsVersion: 0,
  lastUserMessage: null,
  lastTurnEnd: null,
  turnToolCount: 0,
  turnLiveToolName: "",
};
const mk = (p: Partial<PaneView>): PaneView => ({ ...base, ...p });

const panes: PaneRef[] = [
  { id: 1, unbound: false, driver: null },
  { id: 2, unbound: true, driver: null },
];
const envs: RecordEnvelope[] = [{ seq: 1, kind: EnvelopeKind.UserMessage, payload: {} }];
const focused1 = mk({ sessionId: "s_focused", driver: "claude", rawEnvelopes: envs });

test("a non-focused pane's progressByCallId change leaves the projection equal", () => {
  const a = {
    1: focused1,
    2: mk({ progressByCallId: { c0: { text: "line 1\n", eof: false, droppedLines: 0 } } }),
  };
  const b = {
    1: focused1,
    2: mk({ progressByCallId: { c0: { text: "line 1\nline 2\n", eof: false, droppedLines: 0 } } }),
  };
  assert.strictEqual(sameAppInputs(appInputs(a, 1, panes), appInputs(b, 1, panes)), true);
});

test("a change to the focused pane's rawEnvelopes makes the projection differ", () => {
  const a = { 1: focused1, 2: mk({}) };
  const b = {
    1: mk({
      sessionId: "s_focused",
      driver: "claude",
      rawEnvelopes: [...envs, { seq: 2, kind: EnvelopeKind.ModelReply, payload: {} }],
    }),
    2: mk({}),
  };
  assert.strictEqual(sameAppInputs(appInputs(a, 1, panes), appInputs(b, 1, panes)), false);
});

void test("an append to the focused pane's rawEnvelopes in place makes the projection differ by its version", () => {
  const grown: RecordEnvelope[] = [...envs];
  const a = {
    1: mk({ sessionId: "s_focused", driver: "claude", rawEnvelopes: grown, envelopesVersion: 4 }),
    2: mk({}),
  };
  const before = appInputs(a, 1, panes);
  grown.push({ seq: 2, kind: EnvelopeKind.ModelReply, payload: {} });
  const b = {
    1: mk({ sessionId: "s_focused", driver: "claude", rawEnvelopes: grown, envelopesVersion: 5 }),
    2: mk({}),
  };
  assert.strictEqual(a[1].rawEnvelopes, b[1].rawEnvelopes);
  assert.strictEqual(sameAppInputs(before, appInputs(b, 1, panes)), false);
  const same = {
    1: mk({ sessionId: "s_focused", driver: "claude", rawEnvelopes: grown, envelopesVersion: 5 }),
    2: mk({}),
  };
  assert.strictEqual(sameAppInputs(appInputs(b, 1, panes), appInputs(same, 1, panes)), true);
});

test("a non-focused pane gaining a session makes the projection differ", () => {
  const a = { 1: focused1, 2: mk({}) };
  const b = { 1: focused1, 2: mk({ sessionId: "s_child" }) };
  assert.strictEqual(sameAppInputs(appInputs(a, 1, panes), appInputs(b, 1, panes)), false);
});

test("identical snapshots give an equal projection", () => {
  const a = { 1: focused1, 2: mk({ sessionId: "s_child", driver: "codex" }) };
  assert.strictEqual(sameAppInputs(appInputs(a, 1, panes), appInputs(a, 1, panes)), true);
});

test("the focused pane's turn-end, connection and roster each change the projection", () => {
  const a = { 1: focused1, 2: mk({}) };
  const ended = {
    1: mk({
      sessionId: "s_focused",
      driver: "claude",
      rawEnvelopes: envs,
      lastTurnEnd: { seq: 9, kind: EnvelopeKind.Returned, payload: {} },
    }),
    2: mk({}),
  };
  assert.strictEqual(sameAppInputs(appInputs(a, 1, panes), appInputs(ended, 1, panes)), false);
  const closed = {
    1: mk({
      sessionId: "s_focused",
      driver: "claude",
      rawEnvelopes: envs,
      connection: PaneDrawnConnection.CLOSED,
    }),
    2: mk({}),
  };
  assert.strictEqual(sameAppInputs(appInputs(a, 1, panes), appInputs(closed, 1, panes)), false);
  const rostered = {
    1: mk({
      sessionId: "s_focused",
      driver: "claude",
      rawEnvelopes: envs,
      driverGroups: [{ label: "cli", entries: ["claude"] }],
    }),
    2: mk({}),
  };
  assert.strictEqual(sameAppInputs(appInputs(a, 1, panes), appInputs(rostered, 1, panes)), false);
});

test("a focus change makes the projection differ", () => {
  const snaps = {
    1: focused1,
    2: mk({
      sessionId: "s_child",
      driver: "codex",
      rawEnvelopes: [{ seq: 5, kind: EnvelopeKind.UserMessage, payload: {} }],
    }),
  };
  assert.strictEqual(sameAppInputs(appInputs(snaps, 1, panes), appInputs(snaps, 2, panes)), false);
});

test("the focused pane parking makes the projection differ (connection stays connected)", () => {
  const a = {
    1: mk({
      sessionId: "s_focused",
      driver: "claude",
      rawEnvelopes: envs,
      connection: PaneDrawnConnection.CONNECTED,
    }),
    2: mk({}),
  };
  const parked = {
    1: mk({
      sessionId: "s_focused",
      driver: "claude",
      rawEnvelopes: envs,
      connection: PaneDrawnConnection.CONNECTED,
      parkReason: "awaiting input",
    }),
    2: mk({}),
  };
  assert.strictEqual(sameAppInputs(appInputs(a, 1, panes), appInputs(parked, 1, panes)), false);
});

test("the focused pane's language-open tick makes the projection differ", () => {
  const a = { 1: focused1, 2: mk({}) };
  const bumped = {
    1: mk({ sessionId: "s_focused", driver: "claude", rawEnvelopes: envs, languageOpenTick: 1 }),
    2: mk({}),
  };
  assert.strictEqual(sameAppInputs(appInputs(a, 1, panes), appInputs(bumped, 1, panes)), false);
});

const unboundFirst: PaneRef[] = [
  { id: 1, unbound: true, driver: null },
  { id: 2, unbound: true, driver: null },
];

void test("a new model list for an unbound pane without the focus makes the projection differ", () => {
  const first = mk({});
  const second = mk({});
  const before = appInputs({ 1: first, 2: second }, 2, unboundFirst);
  const versioned = { 1: mk({ cliVersions: {} }), 2: second };
  assert.strictEqual(sameAppInputs(before, appInputs(versioned, 2, unboundFirst)), false);
  const grouped = { 1: mk({ driverGroups: [{ label: "cli", entries: ["codex"] }] }), 2: second };
  assert.strictEqual(sameAppInputs(before, appInputs(grouped, 2, unboundFirst)), false);
});

void test("new envelopes in a bound pane without the focus leave the projection equal", () => {
  const boundFirst: PaneRef[] = [
    { id: 1, unbound: false, driver: null },
    { id: 2, unbound: true, driver: null },
  ];
  const second = mk({});
  const earlier = { 1: focused1, 2: second };
  const later = {
    1: mk({ sessionId: "s_focused", driver: "claude", rawEnvelopes: envs, envelopesVersion: 7 }),
    2: second,
  };
  assert.strictEqual(
    sameAppInputs(appInputs(earlier, 2, boundFirst), appInputs(later, 2, boundFirst)),
    true,
  );
});
