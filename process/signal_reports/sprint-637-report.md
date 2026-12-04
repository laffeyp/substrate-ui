# SIGNAL_REPORT — Sprint 637

## 1. Observed

### scope_confirmation

A new gate, `harness/shakeout/electron_security.ts`, launches the app from source, opens a second window through File > New Window, reads every `BrowserWindow`'s effective `webPreferences` in the main process, and requires `contextIsolation` true, `sandbox` true, `nodeIntegration` false, `webSecurity` true in each, with at least two windows. It joins `gates:electron`. No file under `electron/` or `web/` ends changed.

### work_performed

- Authored `harness/shakeout/electron_security.ts` (4,102 bytes before lint edits; header in the style of `csp_holds.ts`; launches through `launchArgs()`, which gives its own `SUBSTRATE_HOME` and `--user-data-dir`).
- Added `npx tsx harness/shakeout/electron_security.ts` to `gates:electron` in `package.json`, directly after `csp_holds.ts`.
- Ran the gate on the tree: exit 0, two windows, four settings each.
- Planted `sandbox: false` at `electron/main.ts:744`, compiled with `npx tsc -p electron`, ran the gate: exit 1, naming both windows and `sandbox`. Reverted the line with Edit; `git diff --stat electron/ web/` is empty.
- Rebuilt and re-ran the gate: exit 0. Ran lint, `tsc -p harness`, pre-commit: exit 0.

### signal_trace

None emitted by the gate's own code (card: Emits none). The app's `WINDOW_OPENED` fires twice per launch via the unchanged `createWindow` path (`electron/main.ts:751`); the gate does not assert it.

### signal_trace_tags

None.

## 2. Expected

The card declared no emitted tags; none were expected. The observation contract expected one line per window with the four settings, and for the plant the window and `sandbox`. Both appeared.

## 3. Delta

### dual_contract_self_grade

**signal contract:** no tags declared; invariants held: `git diff --stat electron/ web/` is empty after the revert; the gate launches through `launchArgs`. Pass.

**artifact contract:**

- `harness/shakeout/electron_security.ts` exists, non-zero size, header comment present, `npm run lint` exit 0. Pass.
- `process/signal_reports/sprint-637-report.md` exists. Pass.
- `package.json` `gates:electron` contains `electron_security.ts`. Pass.
- Content assertion: the gate checks all four settings per window (`WANT` map) and throws when `rows.length < 2`. Pass.

Commands (logs in `runs/packaged/sprint-637-20261204-011048/`, each ending `exit=<n>`; the stamp is in the folder name):

| Log | Command | Exit |
|---|---|---|
| 01-build.log | `npm run build` | 0 |
| 02-gate.log | `npx tsx harness/shakeout/electron_security.ts` | 0 |
| 03-plant-tsc.log | `npx tsc -p electron` with `sandbox: false` | 0 |
| 04-plant-gate.log | the gate against the plant | 1 |
| 05-revert-build.log | `npm run build` after revert | 0 |
| 06-revert-gate.log | the gate after revert | 0 |
| 07-lint.log | `npm run lint` | 0 |
| 08-tsc-harness.log | `npx tsc -p harness` | 0 |
| 09-precommit.log | `uvx pre-commit@4.7.0 run --all-files` | 0 |

Gate output on the tree (02-gate.log, 06-revert-gate.log):

```
electron_security: window 2 (substrate · reveal): contextIsolation=true sandbox=true nodeIntegration=false webSecurity=true
electron_security: window 1 (substrate · reveal): contextIsolation=true sandbox=true nodeIntegration=false webSecurity=true
electron_security: ok — 2 windows, each with contextIsolation=true sandbox=true nodeIntegration=false webSecurity=true
```

Plant refusal (04-plant-gate.log):

```
electron_security: FAIL — window 2 (substrate · reveal): sandbox is false, must be true; window 1 (substrate · reveal): sandbox is false, must be true
```

**overall:** pass

### blackboard_append

Not written (builder instruction: do not edit BLACKBOARD.md). Proposed for the Supervisor:

```
- **2026-12-04 built** — Sprint 637 (electron-window-security-gate) closed. Files: harness/shakeout/electron_security.ts, package.json (gates:electron), process/signal_reports/sprint-637-report.md. Dual contract: pass. Plant sandbox:false refused naming both windows and sandbox. Rubber Duck Pass: 2 observations, recorded.
```

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** the gate emits no signals. The app's `WINDOW_OPENED` (cause boot, then cause menu) fired once per window from `createWindow`.

**Observations:**

- **Observation 1 (card premise, verified against docs):** the card names `webContents.getLastWebPreferences` as a documented method. It is not on the Electron web-contents API page (https://www.electronjs.org/docs/latest/api/web-contents, fetched 2026-12-04; the raw `docs/api/web-contents.md` on `electron/electron` `main` and on the `44-x-y` branch has no match either) and not in `node_modules/electron/electron.d.ts` for 44.9.1. It exists at runtime: a probe in the running app listed `getLastWebPreferences` among the webContents members matching `/pref/i` and returned the effective preferences (`sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, `webSecurity: true`, plus 11 others). The gate uses it, states in its header that it is undocumented, and fails with "getLastWebPreferences is missing" if an upgrade removes it. The probe is `runs/packaged/sprint-637-20261204-011048/probe.ts`.
- **Observation 2 (vocabulary/tooling gap):** the card asks to cite URLs. Cited: https://www.electronjs.org/docs/latest/tutorial/security (item numbers 2, 3, 4, 6, 7 confirmed against the page's headings), https://www.electronjs.org/docs/latest/api/web-contents, https://playwright.dev/docs/api/class-electronapplication (`electronApplication.evaluate` runs a function in the Electron main process with the electron module as first argument; the page text confirmed the serialization behaviour; the gate's use matches `new_window.ts`).
- **Observation 3 (workspace):** `git status` shows `BLACKBOARD.md` modified. This builder did not edit it; the change is from another session in the worktree.

**Dispositions:**

- Observation 1: recorded. The gate depends on an undocumented method, stated in its header. No documented API returns a live window's effective preferences; the alternative (reading the source text of `main.ts`) would not see a second window built differently. Revisit if: an Electron upgrade removes the method (the gate then fails by name).
- Observation 2: resolved-here.
- Observation 3: recorded, no action by this builder.

### status_and_blockers

status: complete

### artifact_payloads

```text
# path: package.json (gates:electron, the inserted segment)
... && npx tsx harness/shakeout/csp_holds.ts && npx tsx harness/shakeout/electron_security.ts && npx tsx harness/shakeout/menu_commands.ts && ...
```

```typescript
// path: harness/shakeout/electron_security.ts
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
import { launchArgs, waitForApp } from "./lib/electron";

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
```
