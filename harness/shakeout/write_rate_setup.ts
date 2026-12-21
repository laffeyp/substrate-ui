// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Streaming and writer sessions and the editor state before the write storm.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ElectronApplication, Page } from "playwright";
import { PaneDrawnConnection } from "../../src/renderer/vocabulary/signals.gen";
import { daemonAt } from "../library/daemon_client";
import { waitForApp } from "../library/window_reading";
import { READ_BOUND, Steps, pollUntil } from "../library/step_verdicts";
import { bigWorkspace } from "../library/code_fixture_workspace";
import { paneState, splitPane, startAttach } from "../library/pane_driving";
import { Network, pendingLine } from "../library/request_tracker";
import {
  ATTACH_BOUND,
  createSession,
  smallWorkspace,
  type Session,
} from "../library/streaming_sessions";

export const WRITES = Number(process.env.WRITES ?? 100);
export const PANES = Number(process.env.PANES ?? 3);
const QUERY = "wr-needle";
const TAG = "w";

export const net = new Network();
export const waitingLines = () => net.pendingNow().map((entry) => pendingLine(entry));
export const steps = new Steps(undefined, waitingLines);

const treeHas = (win: Page, rel: string) =>
  win.evaluate<boolean>(`!!document.querySelector('[data-tree-row="${rel}"]')`);
const shownFile = (win: Page) =>
  win.evaluate<{ tab: string | null; text: string }>(`(function () {
  var tab = document.querySelector('[data-editor-tab][data-active="1"]');
  var host = Array.from(document.querySelectorAll("[data-editor-code]")).filter(function (e) { return e.offsetParent !== null; })[0] || document.querySelector("[data-editor-code]");
  var content = host && host.shadowRoot && host.shadowRoot.querySelector(".cm-content");
  return { tab: tab ? tab.getAttribute("data-editor-tab") : null, text: content ? content.textContent.trim() : "" };
})()`);

async function openLast(win: Page): Promise<void> {
  await win.locator('[data-tree-row="last.txt"]').first().click();
  await pollUntil(
    "last.txt shown with its first text",
    READ_BOUND,
    () => shownFile(win),
    (read) => read.tab === "last.txt" && read.text === "step 0",
  );
}

export async function setUpEditor(win: Page): Promise<void> {
  for (const dir of [TAG, `${TAG}/a`, `${TAG}/d`]) {
    await pollUntil(
      `the tree row ${dir}`,
      READ_BOUND,
      () => treeHas(win, dir),
      (found) => found,
    );
    await win.locator(`[data-tree-row="${dir}"]`).first().click();
    await pollUntil(
      `${dir} opened`,
      READ_BOUND,
      () =>
        win.evaluate<boolean>(
          `document.querySelector('[data-tree-row="${dir}"]').getAttribute("data-tree-active") !== null && document.querySelector('[data-tree-row="${dir}"] [data-tree-name]').textContent.startsWith("▾")`,
        ),
      (open) => open,
    );
  }
  await pollUntil(
    "the tree row last.txt",
    READ_BOUND,
    () => treeHas(win, "last.txt"),
    (found) => found,
  );
  await openLast(win);
  await win.locator('[data-editor-left-tab="search"]').first().click();
  const box = win.locator('[data-search-input="query"]').first();
  await box.waitFor({ state: "visible", timeout: READ_BOUND });
  await box.fill(QUERY);
}

export interface Rig {
  win: Page;
  api: Session;
  writer: string;
  root: string;
  streamers: string[];
  extra: string;
  extraPane: number;
}

export async function setUp(app: ElectronApplication): Promise<Rig> {
  const win = await app.firstWindow({ timeout: 30_000 });
  await net.watchClient(win, 1);
  await waitForApp(win);
  win.setDefaultTimeout(10_000);
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setContentSize(1512, 945);
  });
  const origin = new URL(win.url()).origin;
  net.watch(win, origin, 1);
  const api = daemonAt(origin);
  const { root } = bigWorkspace(TAG);
  writeFileSync(join(root, "last.txt"), "step 0\n");
  const script = Array.from({ length: WRITES }, (_, index) => [
    "bash",
    [`echo ${QUERY}-${index + 1} > f${index + 1}.txt && echo step ${index + 1} > last.txt`],
  ]);
  const made = await api.post("/api/session", {
    driver: "deterministic",
    name: "write-rate",
    workspace: root,
    make_repository: false,
    driver_params: { script },
  });
  const writer = made.session_id as string;
  const streamers = await Promise.all(
    Array.from({ length: PANES - 1 }, (_, index) =>
      createSession(api, `write-rate-${index + 2}`, smallWorkspace(`wr${index + 2}`), true),
    ),
  );
  const extra = await createSession(api, "write-rate-extra", smallWorkspace("wr-extra"), false);
  const sessions = [writer, ...streamers, extra];
  for (let pane = 1; pane <= sessions.length; pane++) {
    if (pane > 1) await splitPane(win, pane);
    await startAttach(win, pane, sessions[pane - 1]);
    await steps.step(`pane ${pane} stream attached`, ATTACH_BOUND, async () => {
      await pollUntil(
        `pane ${pane} connected`,
        ATTACH_BOUND,
        () => paneState(win, pane),
        (state) =>
          state?.sessionId === sessions[pane - 1] &&
          state.connection === String(PaneDrawnConnection.CONNECTED),
      );
    });
  }
  const before = await Promise.all(streamers.map((_, index) => paneState(win, index + 2)));
  for (const id of streamers)
    void api.post(`/api/session/${id}/turn`, { text: "run the script" }).catch(() => undefined);
  for (let index = 0; index < streamers.length; index++) {
    await steps.step(`pane ${index + 2} receives its streaming turn`, ATTACH_BOUND, async () => {
      await pollUntil(
        `pane ${index + 2} envelopes grow`,
        ATTACH_BOUND,
        () => paneState(win, index + 2),
        (state) => (state?.envelopes ?? 0) >= (before[index]?.envelopes ?? 0) + 5,
      );
    });
  }
  return { win, api, writer, root, streamers, extra, extraPane: sessions.length };
}
