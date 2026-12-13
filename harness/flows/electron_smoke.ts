// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Electron smoke flow. Launches the app on an offline roster, binds the first pane as a user
// does, drives one deterministic turn through the prompt input, and reports the controller
// signals the renderer actually emitted (window.__vmSignals). A tag the app did not emit is not
// reported, so a broken open/turn/park path shows as missing coverage as well as a defect.
//
// The FlowContext server is unused: the app spawns its own server on an ephemeral port.

import { _electron as electron } from "playwright";
import type { Flow, EmittedRecord, Defect, FlowContext } from "../shakeout/lib/flow";
import { bindPaneAsUser } from "../library/binding";
import { launchArgs } from "../library/launch";
import { observedSignals, waitForApp } from "../library/window_reading";

export const flow: Flow = {
  name: "electron_smoke",
  declared: [
    "SESSION_OPEN_REQUESTED",
    "SESSION_OPEN_ACKED",
    "TURN_SUBMITTED",
    "STREAM_BATCH_FOLDED",
    "TURN_PARKED",
  ],
  async run(_ctx: FlowContext): Promise<{ emitted: EmittedRecord[]; defects: Defect[] }> {
    let emitted: EmittedRecord[] = [];
    const defects: Defect[] = [];
    const launch = launchArgs();
    const app = await electron.launch({ ...launch.options, timeout: 30_000 });
    try {
      const win = await app.firstWindow({ timeout: 20_000 });
      await waitForApp(win);
      // Bind as a user does. The launch's roster is offline, so the one model row is
      // `deterministic`, the driver this turn runs on.
      await bindPaneAsUser(win);
      const prompt = win.locator("[data-input-bar]").first();
      await prompt.click();
      await prompt.type("hello", { delay: 5 });
      await win.keyboard.press("Enter");
      await win.waitForFunction(
        () =>
          (
            window as unknown as {
              __vm?: { get(id: number): { snapshot(): { parkReason?: unknown } } | null };
            }
          ).__vm
            ?.get(1)
            ?.snapshot().parkReason != null,
        undefined,
        { timeout: 30_000 },
      );
      emitted = await observedSignals(win);
    } catch (err) {
      defects.push({
        category: "electron_smoke_failed",
        observed: err instanceof Error ? err.message : String(err),
        expected: "the pane binds, one deterministic turn typed into the prompt parks",
        reproduces: true,
        severity: "high",
      });
    } finally {
      await app.close().catch(() => undefined);
      launch.cleanup();
    }
    return { emitted, defects };
  },
};
