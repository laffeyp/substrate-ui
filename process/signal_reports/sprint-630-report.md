# SIGNAL_REPORT — Sprint 630

Logs: `runs/packaged/sprint-630-20261203T233312/` (git-ignored), each ending `exit=<n>`, run under bash with `set -o pipefail`, Node v25.9.0. Every gate launched Electron with its own `SUBSTRATE_HOME` and `--user-data-dir`; neither installed app was opened, quit or touched.

## 1. Observed

### scope_confirmation

Raise `electron` from 44.4.5 to 44.9.1, which carries the fix for GHSA-jr5w-w6x2-84p9 (high); set the declared minimum to `^44.9.1`; change no source file; show the Electron gates and the packaged smoke test pass on 44.9.1 and that the framework inside the built app reads 44.9.1.

### work_performed

- Read the advisory and the release notes for every 44.x release from 44.5.0 to 44.9.1 (below).
- `npm install --save-dev electron@44.9.1 --no-audit --no-fund` (log `01`): exit 0, "changed 1 package". It wrote `"electron": "^44.9.1"` in `package.json` (and in the lockfile's root entry) and moved the `node_modules/electron` entry to 44.9.1. Electron's own dependencies did not change. (The other lockfile hunks in `git diff` are sprint 629's, still uncommitted.)
- Ran every command in the card (table below); all passed on the first run, so the 44.4.5 comparison the card reserves for a failing gate was not needed.

### Release notes and advisory (Verify first)

Sources:
- Advisory: https://github.com/advisories/GHSA-jr5w-w6x2-84p9 (read through `gh api /advisories/GHSA-jr5w-w6x2-84p9`): severity high, published 2026-10-23, "Electron: Mitigation for compromised eMudhra intermediate certificates"; electron 44 vulnerable `>= 44.0.0-alpha.1, < 44.9.1`, first patched 44.9.1. Impact text: the update "adds the same block to both Chromium networking and Node.js `tls`, `https` and `fetch`"; apps "that make no network connections are not affected"; "There are no app side workarounds, you must update to a patched version of Electron." The app does make network connections (its window talks to a loopback server; the main process opens external links with `shell.openExternal`, and Chromium fetches in the window run under Electron's network stack).
- Release notes, github.com/electron/electron/releases/tag/v44.5.0, v44.5.1, v44.6.0, v44.7.0, v44.7.1, v44.7.2, v44.8.0, v44.9.0, v44.9.1 (read through `gh api repos/electron/electron/releases/tags/v<version>`; the same text is on releases.electronjs.org). The 44.x line has no breaking-change section in any of the nine.

What the app uses (grep of `electron/main.ts` 1088 lines and `electron/preload.ts` 82 lines): `BrowserWindow` options `titleBarStyle: "hiddenInset"`, `trafficLightPosition`, `backgroundColor`, `webPreferences` (`preload`, `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `webSecurity: true`); `win.setIgnoreMouseEvents(true)` (macOS, only under the gates' isolation flag); `webContents.setWindowOpenHandler` (always `deny`), `will-navigate`, `webContents.send/on/once/reload/openDevTools`; `dialog.showMessageBox/showOpenDialog/showErrorBox`; `shell.openExternal`; `ipcMain.on/handle`, `ipcRenderer.send/invoke/on`, `contextBridge`; `app.requestSingleInstanceLock`, `open-url`, `child-process-gone`; `Menu` (`electron/menu.ts`, `role: "resetZoom"`). No `protocol`, `session`, `net`, `autoUpdater`, `utilityProcess`, `crashReporter`, `powerMonitor`, `Notification`, `clipboard`, `desktopCapturer`, `webview` or `WebContentsView` use.

Notes that touch what the app uses (each, with its effect):
- 44.5.0, "Added launch-failure reporting with `systemErrorCode` to the `app` `child-process-gone` event": the app handles `child-process-gone` (`main.ts:319`) and reads `details.type`, `details.reason`, `details.exitCode`; an added field does not change those. `main_signals.ts` passed.
- 44.5.0, "Fixed a child `WebContentsView` losing focus when its window is reactivated" and "Fixed ... zoom ... `file:` pages": the app uses neither `WebContentsView` nor `setZoom*`; the menu's `resetZoom` role is untouched by the zoom fixes (they concern zoom steps and limits). No effect.
- 44.5.0, "Fixed `setIgnoreMouseEvents(true)` being undone by the next resize on X11" and 44.7.1's Windows mouse-forwarding refactor: platform-specific (X11, Windows); the app's one call runs on macOS. No effect.
- 44.9.0, "Fixed link-opened windows not using the opener's session and `webPreferences`": the app denies every window open (`setWindowOpenHandler` returns `{ action: "deny" }`), so no link-opened window exists. No effect.
- 44.6.0, "Fixed a crash on launch on macOS when the system refused to register the app for sleep/wake notifications": macOS launch path; a crash fix, no API change.
- 44.7.2, "Fixed an issue where clicks posted to a background app were dropped on macOS": macOS input fix; the gates' own driving ran after it (below).
- 44.8.0, 44.7.0 and 44.9.0 notes on `net.fetch`, `autoUpdater`, `utilityProcess`, `setCertificateVerifyProc`: the app does not call them. Node moved to v24.22.0 (44.8.0) and Chromium to 152.0.7977.167 (44.8.0); the main process ran under the new Node in every gate.
- 44.9.1: only the advisory's certificate mitigation.

Everything else in the nine releases is Linux, Windows, WebAuthn, `crashReporter`, `desktopCapturer`, `powerMonitor`, `Notification`, `clipboard`, `shell.showItemInFolder`, `protocol.registerSource`, `autoUpdater` or Chromium backports, none used by the app. No release note requires a source change.

Newer releases exist (44.9.2, 44.10.x through 44.12.1 at the time of reading); the card names 44.9.1, and the caret range admits them; the lockfile holds 44.9.1.

### signal_trace

None from the card. The gates assert the main process's tags; their pass lines are the trace (below).

### signal_trace_tags

None from the card; `main_signals.ts` asserts the 16 main-process records.

## 2. Expected

`Emits` states the main process's tags are unchanged and read by `main_signals.ts`; it is expected to pass on 44.9.1. It did.

## 3. Delta

### dual_contract_self_grade

**signal contract:** `main_signals`: "16 main records in order, window ids in context, SERVER_BOUND port 61124 matches SERVER_STARTED". Pass.

**artifact contract:**

- `package.json`: `"electron": "^44.9.1"`; the only line changed in the file. [pass]
- `package-lock.json`: `node_modules/electron` 44.9.1; root entry `^44.9.1`. [pass]
- `npm ls electron` (log `03`, exit 0): `electron@44.9.1`. [pass]
- No source file changed (`git diff --quiet -- electron web` exit 0). [pass]

**command exit codes:**

| Log | Command | Result |
| --- | --- | --- |
| `00` | `npm audit --json` before | exit 1; moderate 19, high 3, critical 0, total 22; high: electron, tar, vite |
| `01` | `npm install --save-dev electron@44.9.1 --no-audit --no-fund` | exit 0 |
| `02` | `npm ci` | exit 0 |
| `04` | `npx tsc -p electron` | exit 0 |
| `05` | `npx vite build` | exit 0 |
| `06` | `SHAKEOUT_AXIS=C SHAKEOUT_RUNS=1 npx tsx harness/shakeout/run.ts` | exit 0; electron_smoke, electron_menu, electron_deeplink each ok 1/1; "tags 5/5: 5, dead: 0, bugs: 0" |
| `07` | `lifecycle_gates.ts` | exit 0; "lifecycle_gates: all passed" |
| `07` | `main_signals.ts` | exit 0; see above |
| `07` | `csp_holds.ts` | exit 0; "policy set; a turn, five lenses, side and down, find, records, settings; no violation, no insecure-policy warning" |
| `07` | `menu_commands.ts` | exit 0; "Settings... opens the dialog; Escape closes it; accelerator CmdOrCtrl+W; Close Pane ended ... (user_close ...)" |
| `08` | `npm run pack:runtime` | exit 0 |
| `09` | `npx electron-builder --mac --config electron-builder.config.js -c.mac.identity=null -c.mac.notarize=false` | exit 0; log: `packaging platform=darwin arch=arm64 electron=44.9.1`, `skipped macOS code signing reason=identity explicitly is set to null`, `building target=DMG ... dist-electron/Substrate-1.1.0-arm64.dmg` |
| `10` | `SMOKE_UNSIGNED=1 SMOKE_DRIVER=deterministic SMOKE_APP=$PWD/dist-electron/mac-arm64/Substrate.app npx tsx harness/shakeout/packaged_app_smoke.ts` | exit 0; "packaged_app_smoke[packaged]: ok - typed reply ... reached the transcript, deterministic turn parked, Structure graph populated" |
| `11` | `PlistBuddy -c "Print :CFBundleVersion"` on `Substrate.app/Contents/Frameworks/Electron Framework.framework/Resources/Info.plist` | `44.9.1` (also `node_modules/electron/dist/Electron.app/Contents/Info.plist` `CFBundleVersion` 44.9.1, the binary the source gates ran) |
| `12` | `npm audit --json` after | exit 1; moderate 19, high 2, critical 0, total 21; high: tar, vite; electron not listed (its moderate GHSA-x562-297c-g43g, fixed in 44.5.0, is gone too) |
| `13` | `uvx pre-commit@4.7.0 run --all-files` | exit 0; 13 hooks passed |

`npm run pack:dev` was not run as written (its `npm run build` stops at mypy on `server.py`). Its other steps ran: `npx tsc -p electron` (`04`), `npx vite build` (`05`), `pack:runtime` (`08`), electron-builder with its arguments (`09`).

Observation: the 44.9.1 binary downloads on the first launch (Electron 44's `index.js` calls `install.js` when `path.txt` is missing; the package has no postinstall), so `npm ci` alone leaves `node_modules/electron/dist` absent until the first gate runs. The first gate (`06`) took that download.

**overall:** pass.

### blackboard_append

Not written (the lead owns BLACKBOARD.md for this run). Proposed:

```
- **2026-12-04 built** — Sprint 630 (Electron 44.4.5 to 44.9.1) closed. Files: package.json (electron ^44.9.1), package-lock.json, process/signal_reports/sprint-630-report.md. GHSA-jr5w-w6x2-84p9 no longer applies; audit 22 -> 21 (high 3 -> 2: tar, vite). Electron gates (axis C, lifecycle, main_signals, csp_holds, menu_commands) and the packaged smoke test pass on 44.9.1; framework plist reads 44.9.1. Dual contract: pass.
```

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** no card-level signals; the gates' own lines are above.

- Payload anomaly: the first Electron launch downloads the binary (see above); a CI or fresh checkout pays it on the first gate. Disposition: `recorded`.
- Payload anomaly: the card's text "`npm ls electron` prints `electron@44.9.1`" holds; `npm ci` leaves `dist` absent until first launch. Disposition: `recorded`.
- Vocabulary gap, missing pair, order, timing, tone: none.

### status_and_blockers

`status: complete`

### artifact_payloads

`package.json` line 49: `"electron": "^44.9.1",` (was `^44.4.5`). `package-lock.json`: `node_modules/electron` `version` 44.9.1 with its `resolved` and `integrity`; root `devDependencies.electron` `^44.9.1`.
