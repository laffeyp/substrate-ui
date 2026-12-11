// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Every window's security settings hold (sprint 637; plan PLAN-2026-12-03-analysis-tooling-r2.md, card E1).
//
// Electron's security checklist (https://www.electronjs.org/docs/latest/tutorial/security) asks for context
// isolation (item 3), the sandbox (item 4), Node integration off (item 2) and web security on (item 6).
// electron/main.ts sets all four in the one `new BrowserWindow` in createWindow. This gate reads what each
// live window actually has, so a change that weakens one in any window fails here. The Content-Security-Policy
// item (item 7) is csp_holds.ts.
//
// Steps: launch from source with the gate's own SUBSTRATE_HOME and user-data dir; open a second window through
// File > New Window (the app's own path, as new_window.ts does); in the main process, for every BrowserWindow,
// read `webContents.getLastWebPreferences()` and compare the four settings. The gate fails if it sees fewer than
// two windows, so it cannot pass by reading none, and if the method is missing or returns no field.
//
// `getLastWebPreferences` is in Electron 44.9.1's runtime (probed in sprint 637) and returns the effective
// preferences, but electron.d.ts and the web-contents API page (https://www.electronjs.org/docs/latest/api/web-contents)
// do not list it. A major Electron upgrade can remove it; the gate then fails with "getLastWebPreferences is
// missing" rather than passing. Main-process code runs through
// https://playwright.dev/docs/api/class-electronapplication (electronApplication.evaluate).

import { _electron as electron } from "playwright";
import { launchArgs } from "../library/launch";
import { waitForApp } from "../library/window_reading";

const WANT = { contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true } as const;
type Setting = keyof typeof WANT;
const SETTINGS = Object.keys(WANT) as Setting[];

interface Row { window: number; title: string; prefs: Record<string, unknown> | null }

async function main(): Promise<void> {
  const launch = launchArgs();
  const app = await electron.launch({ ...launch.options, timeout: 60_000 });
  let code = 1;
  try {
    const one = await app.firstWindow({ timeout: 30_000 });
    await waitForApp(one);
    const [two] = await Promise.all([
      app.waitForEvent("window", { timeout: 20_000 }),
      app.evaluate(({ Menu }) => {
        const item = Menu.getApplicationMenu()?.getMenuItemById("menu-new-window");
        if (!item) throw new Error("menu item not found: menu-new-window");
        (item as unknown as { click(): void }).click();
      }),
    ]);
    await waitForApp(two);

    const rows: Row[] = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((win) => {
        const wc = win.webContents as unknown as { getLastWebPreferences?: () => Record<string, unknown> };
        return { window: win.id, title: win.getTitle(), prefs: typeof wc.getLastWebPreferences === "function" ? wc.getLastWebPreferences() : null };
      }));

    if (rows.length < 2) throw new Error(`found ${rows.length} window(s); the gate needs at least 2`);
    const failures: string[] = [];
    for (const r of rows) {
      if (!r.prefs) { failures.push(`window ${r.window} (${r.title}): getLastWebPreferences is missing`); continue; }
      const line = SETTINGS.map((s) => `${s}=${String(r.prefs![s])}`).join(" ");
      console.log(`electron_security: window ${r.window} (${r.title}): ${line}`);
      for (const s of SETTINGS) {
        if (r.prefs[s] !== WANT[s]) failures.push(`window ${r.window} (${r.title}): ${s} is ${JSON.stringify(r.prefs[s])}, must be ${WANT[s]}`);
      }
    }
    if (failures.length) throw new Error(failures.join("; "));
    console.log(`electron_security: ok — ${rows.length} windows, each with ${SETTINGS.map((s) => `${s}=${WANT[s]}`).join(" ")}`);
    code = 0;
  } catch (e) {
    console.error(`electron_security: FAIL — ${(e as Error).message}`);
  } finally {
    await app.close().catch(() => undefined);
    launch.cleanup();
  }
  process.exit(code);
}

void main();
