// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 528 — renderer crash recovery gate.
//
// Steps:
//   1. Launch the app, bind pane 1 to a session.
//   2. Mock dialog.showMessageBox in main to auto-pick Reopen (button 0).
//   3. Kill the renderer from main (forcefullyCrashRenderer).
//   4. Wait for the window to reload and the __vm to come back.
//   5. Read main.jsonl for RENDERER_GONE → RENDERER_RECOVERY_OFFERED →
//      RENDERER_RECOVERY_CHOSEN → WINDOW_REOPENED.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { _electron as electron, type ElectronApplication } from "playwright";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { waitForApp } from "../library/window_reading";

interface MainRecord {
  name: string;
  payload: Record<string, unknown>;
}

function mainRecords(state: string): MainRecord[] {
  const traces = join(state, "electron", "logs", "traces");
  const boot = readdirSync(traces).sort().pop()!;
  return readFileSync(join(traces, boot, "main.jsonl"), "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as MainRecord);
}

async function reloadedPage(
  app: ElectronApplication,
  expression: string,
  timeout: number,
): Promise<void> {
  const ok = await app.evaluate(
    async ({ BrowserWindow }, arg) => {
      const wc = BrowserWindow.getAllWindows()[0].webContents;
      const until = Date.now() + arg.timeout;
      while (Date.now() < until) {
        if (!wc.isCrashed() && !wc.isLoading()) {
          const seen: unknown = await wc.executeJavaScript(arg.expression).catch(() => false);
          if (seen === true) return true;
        }
        await new Promise((done) => setTimeout(done, 200));
      }
      return false;
    },
    { expression, timeout },
  );
  if (!ok) throw new Error("the reloaded window never satisfied: " + expression);
}

async function main(): Promise<void> {
  const launch = launchArgs();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  try {
    const win = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(win);
    await bindPaneAsUser(win);

    await win.waitForFunction(
      () =>
        document.querySelectorAll("[data-vm-transcript-mount] [data-session-start-line]").length >
        0,
      undefined,
      { timeout: 15_000 },
    );

    // Mock dialog.showMessageBox in the main process to auto-pick the first button (Reopen).
    // The render-process-gone handler awaits the dialog; the mock resolves it at once.
    await app.evaluate(async ({ dialog }) => {
      const held = dialog as unknown as { __origShowMessageBox?: typeof dialog.showMessageBox };
      held.__origShowMessageBox = dialog.showMessageBox;
      dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false });
    });

    // Kill the renderer from main.
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer();
    });

    // The deferred reload fires after setTimeout(..., 0). Wait for the window to come back.
    await reloadedPage(app, "window.__vm != null", 30_000);

    // Restore the original dialog.
    await app.evaluate(async ({ dialog }) => {
      const held = dialog as unknown as { __origShowMessageBox?: typeof dialog.showMessageBox };
      if (held.__origShowMessageBox) {
        dialog.showMessageBox = held.__origShowMessageBox;
        delete held.__origShowMessageBox;
      }
    });

    // The reloaded window should show the pane (picker or restored session).
    await reloadedPage(
      app,
      'document.querySelector("[data-input-bar]") != null' +
        ' || document.querySelector("input[data-ws-input]") != null',
      15_000,
    );

    // Close the app and read the trace.
    await app.close();
    const records = mainRecords(launch.state);
    const tags = records.map((rec) => rec.name);

    const hasGone = tags.includes("RENDERER_GONE");
    const hasOffered = tags.includes("RENDERER_RECOVERY_OFFERED");
    const hasChosen = tags.includes("RENDERER_RECOVERY_CHOSEN");
    const hasReopened = tags.includes("WINDOW_REOPENED");

    if (!hasGone) throw new Error("RENDERER_GONE not in trace");
    if (!hasOffered) throw new Error("RENDERER_RECOVERY_OFFERED not in trace");
    if (!hasChosen) throw new Error("RENDERER_RECOVERY_CHOSEN not in trace");
    if (!hasReopened) throw new Error("WINDOW_REOPENED not in trace");

    const offered = records.find((rec) => rec.name === "RENDERER_RECOVERY_OFFERED")!;
    const chosen = records.find((rec) => rec.name === "RENDERER_RECOVERY_CHOSEN")!;
    if (offered.payload.rapid !== false) {
      throw new Error(
        "RENDERER_RECOVERY_OFFERED.rapid expected false, got " + String(offered.payload.rapid),
      );
    }
    if (chosen.payload.action !== "reopen") {
      throw new Error(
        "RENDERER_RECOVERY_CHOSEN.action expected reopen, got " + String(chosen.payload.action),
      );
    }

    const goneIdx = tags.indexOf("RENDERER_GONE");
    const offeredIdx = tags.indexOf("RENDERER_RECOVERY_OFFERED");
    const chosenIdx = tags.indexOf("RENDERER_RECOVERY_CHOSEN");
    const reopenedIdx = tags.indexOf("WINDOW_REOPENED");
    if (!(goneIdx < offeredIdx && offeredIdx < chosenIdx && chosenIdx < reopenedIdx)) {
      throw new Error(
        `tag ordering wrong: GONE@${goneIdx} OFFERED@${offeredIdx}` +
          ` CHOSEN@${chosenIdx} REOPENED@${reopenedIdx}`,
      );
    }

    console.log(
      "renderer_crash_recovery: ok — renderer killed, dialog auto-answered Reopen, window reloaded;" +
        ` trace: RENDERER_GONE@${goneIdx} RENDERER_RECOVERY_OFFERED@${offeredIdx}(rapid=false)` +
        ` RENDERER_RECOVERY_CHOSEN@${chosenIdx}(action=reopen) WINDOW_REOPENED@${reopenedIdx}`,
    );
    code = 0;
  } catch (err) {
    console.error(`renderer_crash_recovery: FAIL — ${(err as Error).message}`);
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup();
  }
  process.exit(code);
}

main();
