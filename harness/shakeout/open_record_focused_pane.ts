// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// File > Open Record binds the pane that opened the dialog, even if focus moves before it answers.

import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication, type Page } from "playwright";
import { Signal } from "../../electron/signals.gen";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { clickMenuItem, setContentSize } from "../library/main_process_driving";
import { firstTurn, focusPane, splitPane } from "../library/pane_driving";
import { scratchDir } from "../library/scratch_folders";
import { pollUntil } from "../library/step_verdicts";
import { windowRecords } from "../library/trace_reading";
import { waitForApp, waitForExpression } from "../library/window_reading";

interface Binding {
  sessionId: string | null;
  sessionName: string | null;
}

async function paneBindings(windowPage: Page): Promise<Binding[]> {
  return windowPage.evaluate(() =>
    [1, 2].map((pane) => {
      const { __vm: registry } = window as unknown as {
        __vm: { get(pane: number): { snapshot(): Binding } | undefined };
      };
      const snapshot = registry.get(pane)?.snapshot();
      if (!snapshot) throw new Error(`pane ${pane} has no binding to inspect`);
      return { sessionId: snapshot.sessionId, sessionName: snapshot.sessionName };
    }),
  );
}

async function confirmFocus(windowPage: Page, pane: number): Promise<void> {
  await focusPane(windowPage, pane);
  await waitForExpression(
    windowPage,
    `window.__substrateChrome?.getSnapshot().focusedPane === ${pane}`,
    { timeout: 5_000 },
  );
}

interface PendingDialog {
  answerRecordDialog?: () => void;
}

async function openRecord(app: ElectronApplication, windowPage: Page, root: string): Promise<void> {
  await app.evaluate(({ dialog }, picked) => {
    dialog.showOpenDialog = () =>
      new Promise((resolve) => {
        (globalThis as PendingDialog).answerRecordDialog = () =>
          resolve({ canceled: false, filePaths: [picked] });
      });
  }, root);
  await confirmFocus(windowPage, 2);
  await clickMenuItem(app, "menu-open-record");
  await pollUntil(
    "native Open Record dialog requested",
    5_000,
    () => app.evaluate(() => Boolean((globalThis as PendingDialog).answerRecordDialog)),
    Boolean,
  );
  await confirmFocus(windowPage, 1);
  console.log("menu opened from pane 2, dialog answered with pane 1 focused");
  await app.evaluate(() => (globalThis as PendingDialog).answerRecordDialog?.());
  await waitForExpression(
    windowPage,
    `window.__vmSignals?.some((signal) => signal.name === "${Signal.RECORD_OPENED}")`,
    { timeout: 15_000 },
  );
}

async function main(): Promise<void> {
  const home = scratchDir("open-record-focused-pane-home-");
  const launch = launchArgs({ env: { HOME: home } });
  let app: ElectronApplication | undefined;
  try {
    app = await electron.launch({ ...launch.options, timeout: 60_000 });
    const windowPage = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(windowPage);
    await setContentSize(app);
    await bindPaneAsUser(windowPage, "deterministic", { folder: home });
    await firstTurn(windowPage, 1);
    await splitPane(windowPage, 2);
    await bindPaneAsUser(windowPage, "deterministic", { folder: home });
    await firstTurn(windowPage, 2);

    const [firstBefore, secondBefore] = await paneBindings(windowPage);
    assert.ok(firstBefore.sessionId && secondBefore.sessionId, "both panes need sessions");
    assert.notEqual(firstBefore.sessionId, secondBefore.sessionId, "sessions must be distinct");
    const root = join(launch.state, "sessions", secondBefore.sessionId, "record");
    assert.ok(existsSync(root), `missing scratch record ${root}`);
    console.log(`picked root: ${root}`);
    console.log(
      `before: pane 1 ${JSON.stringify(firstBefore)}, pane 2 ${JSON.stringify(secondBefore)}`,
    );

    await openRecord(app, windowPage, root);
    const [firstAfter, secondAfter] = await paneBindings(windowPage);
    console.log(
      `after: pane 1 ${JSON.stringify(firstAfter)}, pane 2 ${JSON.stringify(secondAfter)}`,
    );
    await app.close();
    const opened = windowRecords(launch).filter(
      (record) => record.name === String(Signal.RECORD_OPENED),
    );
    console.log("RECORD_OPENED trace:", JSON.stringify(opened));

    assert.equal(opened.length, 1, "expected one RECORD_OPENED");
    assert.equal(opened[0].payload.outcome, "attached", "scratch record must open");
    assert.deepEqual(
      secondAfter,
      { sessionId: null, sessionName: root },
      "pane 2 should bind the picked record root",
    );
    assert.deepEqual(firstAfter, firstBefore, "pane 1 should retain its session and name");
    assert.equal(opened[0].pane_id, 2, "RECORD_OPENED must have pane 2 context");
    assert.deepEqual(opened[0].payload, { pane_id: 2, how: "open_record", outcome: "attached" });
    console.log("open_record_focused_pane: ok");
  } finally {
    await app?.close().catch(() => undefined);
    launch.cleanup();
  }
}

main().catch((error: unknown) => {
  console.error("open_record_focused_pane: FAIL", error);
  process.exitCode = 1;
});
