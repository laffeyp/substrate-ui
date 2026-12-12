// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ElectronApplication, Page } from "playwright";
import { PaneDrawnConnection } from "../../web/vocabulary/signals.gen";
import { FRAME_SAMPLER, WATCH_EDITOR } from "../library/frame_sampler";
import { setContentSize } from "../library/main_process_driving";
import { waitForApp } from "../library/window_reading";
import {
  ATTACH_BOUND,
  Network,
  READ_BOUND,
  createSession,
  focusPane,
  paneState,
  sessionApi,
  setEditor,
  smallWorkspace,
  splitPane,
  startAttach,
  until,
} from "./lib/window_load";

const treeRows = (win: Page) =>
  win.evaluate<string[]>(
    "Array.from(document.querySelectorAll('[data-tree-row]')).filter(function (e) { return e.offsetParent !== null; }).map(function (e) { return e.getAttribute('data-tree-row'); })",
  );
export const codeText = (win: Page) =>
  win.evaluate<string>(
    "(function () { var host = Array.from(document.querySelectorAll('[data-editor-code]')).filter(function (e) { return e.offsetParent !== null; })[0]; var r = host && host.shadowRoot; var c = r && r.querySelector('.cm-content'); return c ? c.textContent : ''; })()",
  );

/** The window with pane 1 streaming and the editor open on its workspace; the sampler is not yet
 * installed. */
export interface Rig {
  win: Page;
  net: Network;
  root: string;
  original: string;
  before: string;
}

export async function setUp(app: ElectronApplication): Promise<Rig> {
  const win = await app.firstWindow({ timeout: 30_000 });
  const net = new Network();
  await net.watchClient(win, 1); // before the page's own scripts run where they can (sprint 707)
  await waitForApp(win);
  win.setDefaultTimeout(10_000);
  await setContentSize(app);
  const origin = new URL(win.url()).origin;
  net.watch(win, origin, 1);
  const api = sessionApi(origin);

  // Pane 1: a streaming session whose workspace the editor opens; its turn starts from this
  // process, outside the page's pool.
  const root = smallWorkspace("drawing-free");
  const original = "save me, first line\nsecond line\n";
  writeFileSync(join(root, "save_me.txt"), original);
  const streaming = await createSession(api, "drawing-free-stream", root, true);
  await startAttach(win, 1, streaming);
  await until(
    "pane 1 connected",
    ATTACH_BOUND,
    () => paneState(win, 1),
    (state) =>
      state?.sessionId === streaming && state.connection === String(PaneDrawnConnection.CONNECTED),
  );
  await splitPane(win, 2);
  void api
    .post(`/api/session/${streaming}/turn`, { text: "run the script" })
    .catch(() => undefined);
  await until(
    "pane 1 receives its streaming turn",
    ATTACH_BOUND,
    () => paneState(win, 1),
    (state) => (state?.envelopes ?? 0) >= 5,
  );

  // The editor on pane 1, save_me.txt shown, before the load: the file open is a request and must
  // not wait on the pool.
  await focusPane(win, 1);
  await setEditor(win, true, READ_BOUND);
  await until(
    "the tree row save_me.txt",
    READ_BOUND,
    () => treeRows(win),
    (rows) => rows.includes("save_me.txt"),
  );
  await win.locator('[data-tree-row="save_me.txt"]').first().click();
  const before = await until(
    "save_me.txt shown",
    READ_BOUND,
    () => codeText(win),
    (text) => text.includes("save me"),
  );
  await win.locator("[data-editor-code]").filter({ visible: true }).first().click();
  await win.keyboard.press("Meta+ArrowUp");
  await win.evaluate(FRAME_SAMPLER);
  await win.evaluate(WATCH_EDITOR);
  return { win, net, root, original, before };
}
