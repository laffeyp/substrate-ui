// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { strict as assert } from "node:assert";
import { _electron as electron } from "playwright";
import { launchArgs, closeWithin } from "../library/launch";
import { waitForApp } from "../library/window_reading";

async function main(): Promise<void> {
  const launch = launchArgs({
    env: {
      SUBSTRATE_GATE_ISOLATE: "1",
      SUBSTRATE_TEST_SHOW_WINDOWS: "0",
      SUBSTRATE_UI_DEBUG: "0",
    },
  });
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  try {
    const page = await app.firstWindow();
    await waitForApp(page);
    const nativeState = () =>
      app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows().map((window) => ({
          visible: window.isVisible(),
          focused: window.isFocused(),
        })),
      );
    assert.deepEqual(await nativeState(), [{ visible: false, focused: false }]);
    const input = page.locator("input[data-ws-input]").first();
    await input.fill("hidden renderer input proof");
    assert.equal(await input.inputValue(), "hidden renderer input proof");
    const dialogResults = await app.evaluate(async ({ dialog }) => {
      dialog.showErrorBox("Hidden test", "Startup failure remains off the desktop");
      const message = await dialog.showMessageBox({
        message: "Test cancellation",
        buttons: ["Retry", "Cancel"],
        cancelId: 1,
      });
      const folder = await dialog.showOpenDialog({ properties: ["openDirectory"] });
      return { response: message.response, canceled: folder.canceled, paths: folder.filePaths };
    });
    assert.deepEqual(dialogResults, { response: 1, canceled: true, paths: [] });
    const pixels = await page.screenshot({ path: process.env.HIDDEN_WINDOW_SCREENSHOT });
    assert.ok(pixels.length > 1000, `screenshot has ${pixels.length} bytes`);
    assert.deepEqual(await nativeState(), [{ visible: false, focused: false }]);
    console.log(
      JSON.stringify({
        hidden: true,
        focused: false,
        input: true,
        screenshot_bytes: pixels.length,
        state: launch.state,
      }),
    );
  } finally {
    await closeWithin(app, 5000);
    launch.cleanup();
  }
}
void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
