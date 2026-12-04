# REVIEW 2026-12-04: Electron's security checklist against `electron/main.ts` and `electron/preload.ts`

Sprint 638 (plan card E2). Subject: the 20 numbered items of Electron's security checklist, checked once against the app's main and preload code at the worktree's `HEAD` plus the uncommitted sprint 637 gate. Electron installed: 44.9.1 (`package-lock.json`, `node_modules/electron/package.json`).

## Result

Of 20 items, 13 are met, 2 do not apply, 5 are not met. The five gaps are item 5 (no permission handler), 13 (the navigation filter lets non-`http(s)` URLs through), 16 (Electron is behind), 17 (no IPC sender validation) and 19 (no fuses flipped). Each gap is stated exactly in its section and becomes its own card; this review changes no code.

| Item | Subject | Verdict | Asserted by a gate |
|---|---|---|---|
| 1 | Only load secure content | meets | none |
| 2 | Node.js integration off | meets | `electron_security.ts` |
| 3 | Context isolation | meets | `electron_security.ts` |
| 4 | Process sandboxing | meets | `electron_security.ts` |
| 5 | Session permission requests | not met | none |
| 6 | `webSecurity` | meets | `electron_security.ts` |
| 7 | Content Security Policy | meets | `csp_holds.ts` |
| 8 | `allowRunningInsecureContent` | meets | none |
| 9 | Experimental features | meets | none |
| 10 | `enableBlinkFeatures` | meets | none |
| 11 | `<webview>` `allowpopups` | not applicable | none |
| 12 | `<webview>` options | not applicable | none |
| 13 | Limit navigation | not met | none |
| 14 | Limit new windows | meets | none |
| 15 | `shell.openExternal` | meets | none |
| 16 | Current Electron | not met | none |
| 17 | IPC sender validation | not met | none |
| 18 | `file://` and custom protocols | meets | none |
| 19 | Fuses | not met | none |
| 20 | Electron APIs in preload | meets | none |

## Sources and method

- The checklist text was read from `docs/tutorial/security.md` on the `44-x-y` branch of `electron/electron` (https://raw.githubusercontent.com/electron/electron/44-x-y/docs/tutorial/security.md, fetched 2026-12-04). Its 20 headings are identical to the same file on `main`. The published page is https://www.electronjs.org/docs/latest/tutorial/security; its item numbers 1 to 20 match.
- Each API an item names was checked in the `main` branch of the same repository, raw files under `docs/api/` and `docs/tutorial/`, URLs given per item. `docs/api/structures/ipc-main-event.md` on `44-x-y` also lists `senderFrame`.
- Behaviour claims about effective settings come from `webContents.getLastWebPreferences()` read in the running app (sprint 637, `runs/packaged/sprint-637-20261204-011048/probe.ts`). That method is in Electron 44.9.1's runtime and absent from the 44-x-y `docs/api/web-contents.md`, so those values are measured, not documented.
- Code read in full: `electron/main.ts` (1,088 lines), `electron/preload.ts` (82 lines). `electron/menu.ts` was read for IPC and `openExternal` use only (grep). Renderer callers of `window.open` and `target="_blank"` were found by grep over `web/`.

## Item 1. Only load secure content

Checklist: resources not included with the application load over HTTPS, not HTTP (https://www.electronjs.org/docs/latest/tutorial/security#1-only-load-secure-content).

Applies. Verdict: meets, with a note.

- Every window loads `http://127.0.0.1:<port>/?atom-transcript=1&electron=1` (`electron/main.ts:882`; the crash-recovery path at `electron/main.ts:788` loads the same origin). The server behind that port is the app's own backend, spawned by main from the bundle (`electron/main.ts:564-587`, packaged interpreter at `Contents/Resources/python`), so the page is an included resource, not remote content.
- The page cannot pull other resources: its Content Security Policy sets `default-src`, `script-src`, `style-src` and `connect-src` to `'self'` and `img-src` to `'self' data:` (`web/reveal.html:13`).
- Links to other origins never load in the window; they open in the system browser (items 13 to 15).
- Note: the item's own wording forbids `http:`. The app uses `http:` on the loopback address for its own backend, which the item's reasons (integrity and eavesdropping between the app and a remote host) do not cover.

## Item 2. Do not enable Node.js integration for remote content

Checklist: https://www.electronjs.org/docs/latest/tutorial/security#2-do-not-enable-nodejs-integration-for-remote-content. API: `webPreferences.nodeIntegration` (https://www.electronjs.org/docs/latest/api/browser-window).

Applies. Verdict: meets.

- `nodeIntegration: false` at `electron/main.ts:745`, in the only `new BrowserWindow` (`electron/main.ts:727`). Measured in the running app: `nodeIntegration=false`, `nodeIntegrationInWorker=false`, `nodeIntegrationInSubFrames=false`.
- Asserted for every window by `harness/shakeout/electron_security.ts` (sprint 637), with a plant (`sandbox: false`) refused.

## Item 3. Enable context isolation

Checklist: https://www.electronjs.org/docs/latest/tutorial/security#3-enable-context-isolation. Doc: https://www.electronjs.org/docs/latest/tutorial/context-isolation.

Applies. Verdict: meets.

- `contextIsolation: true` at `electron/main.ts:743`. Asserted by `harness/shakeout/electron_security.ts`.
- The preload reaches the page only through `contextBridge.exposeInMainWorld` (`electron/preload.ts:57`).

## Item 4. Enable process sandboxing

Checklist: https://www.electronjs.org/docs/latest/tutorial/security#4-enable-process-sandboxing. Doc: https://www.electronjs.org/docs/latest/tutorial/sandbox.

Applies. Verdict: meets.

- `sandbox: true` at `electron/main.ts:744`. Asserted by `harness/shakeout/electron_security.ts`; the sprint 637 plant of `sandbox: false` failed the gate naming both windows and `sandbox`.
- The preload imports only `electron` (`electron/preload.ts:15`; header comment, `electron/preload.ts:9-13`), so it loads under the sandbox, as the gate's two launches show.
- The checklist notes that `nodeIntegration: true` and disabled context isolation each disable the sandbox; both are off here (items 2, 3).

## Item 5. Handle session permission requests from remote content

Checklist: https://www.electronjs.org/docs/latest/tutorial/security#5-handle-session-permission-requests-from-remote-content. API: `ses.setPermissionRequestHandler` (https://www.electronjs.org/docs/latest/api/session).

Applies in part: the app loads no remote content, but its one window's session is the default session. Verdict: not met.

- Gap: no permission handler is set. `session` is not imported (`electron/main.ts:15` imports `app, BrowserWindow, shell, ipcMain, dialog, screen`), and a grep of `electron/*.ts` for `setPermissionRequestHandler`, `setPermissionCheckHandler` and `session.` finds only an unrelated comment (`electron/invariants.ts:369`).
- The checklist states the consequence (line 283 of the file): Electron approves every permission request when no custom handler exists. The loopback origin therefore holds every permission it asks for.
- The source of any request is the page itself (`web/`); no iframe, `<webview>` or second origin exists (items 11, 12).

## Item 6. Do not disable `webSecurity`

Checklist: https://www.electronjs.org/docs/latest/tutorial/security#6-do-not-disable-websecurity.

Applies. Verdict: meets.

- `webSecurity: true` at `electron/main.ts:746`. Asserted by `harness/shakeout/electron_security.ts`.

## Item 7. Define a Content Security Policy

Checklist: https://www.electronjs.org/docs/latest/tutorial/security#7-define-a-content-security-policy. Delivery by header or `<meta>`.

Applies. Verdict: meets.

- Policy in a `<meta http-equiv="Content-Security-Policy">` at `web/reveal.html:13`: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'`. No `'*'`; `script-src 'self'` as the item recommends.
- Asserted by `harness/shakeout/csp_holds.ts`: the policy string equals `POLICY` (`harness/shakeout/csp_holds.ts:19,40`) and no violation fires across a driven session.
- Note: the checklist names the HTTP header as the preferred delivery and the `<meta>` tag as the case for `file://` (checklist lines 406-409 of the 44-x-y file). The page here is served over HTTP, and `server.py` sets no `Content-Security-Policy` header (grep, no match). The item accepts the `<meta>` form.

## Item 8. Do not enable `allowRunningInsecureContent`

Checklist: https://www.electronjs.org/docs/latest/tutorial/security#8-do-not-enable-allowrunninginsecurecontent.

Applies. Verdict: meets.

- Not set in `webPreferences` (`electron/main.ts:741-747`). Measured in the running app: `allowRunningInsecureContent=false`.
- No gate asserts it.

## Item 9. Do not enable experimental features

Checklist: https://www.electronjs.org/docs/latest/tutorial/security#9-do-not-enable-experimental-features.

Applies. Verdict: meets.

- `experimentalFeatures` is not set (`electron/main.ts:741-747`). Measured: `experimentalFeatures=false`. No gate asserts it.

## Item 10. Do not use `enableBlinkFeatures`

Checklist: https://www.electronjs.org/docs/latest/tutorial/security#10-do-not-use-enableblinkfeatures.

Applies. Verdict: meets.

- `enableBlinkFeatures` is not set (`electron/main.ts:741-747`). Measured: `enableBlinkFeatures=""`. No gate asserts it.

## Item 11. `<webview>`: do not use `allowpopups`

Checklist: https://www.electronjs.org/docs/latest/tutorial/security#11-do-not-use-allowpopups-for-webviews. API: https://www.electronjs.org/docs/latest/api/webview-tag.

Does not apply.

- `webviewTag` is false at runtime (measured; `electron/main.ts:741-747` does not set it). `web/` contains no `<webview>` (grep over `*.ts`, `*.tsx`, `*.html`, excluding `dist`).

## Item 12. Verify WebView options before creation

Checklist: https://www.electronjs.org/docs/latest/tutorial/security#12-verify-webview-options-before-creation.

Does not apply, for the reason in item 11. No `will-attach-webview` handler exists (grep of `electron/*.ts`), and none is needed while `webviewTag` is false. A change that enables `webviewTag` makes this item and item 11 apply.

## Item 13. Disable or limit navigation

Checklist: https://www.electronjs.org/docs/latest/tutorial/security#13-disable-or-limit-navigation. API: `will-navigate` (https://www.electronjs.org/docs/latest/api/web-contents#event-will-navigate).

Applies. Verdict: not met.

- The window registers `will-navigate` (`electron/main.ts:876-881`). The handler prevents the navigation only when `isExternal(url)` is true (`electron/main.ts:877-879`).
- `isExternal` returns false for any URL that does not start with `http://` or `https://` (`electron/main.ts:863`), and false for the app's own origin (`electron/main.ts:865-866`).
- Gap: a navigation to `file:`, `data:`, `ftp:` or any other non-`http(s)` scheme is not prevented. The item's rule is to allow only the URLs the app expects. The own-origin comparison uses `new URL(...).origin`, which is the parser the item recommends (checklist lines 619-621), but the allowlist is inverted: it blocks known-external `http(s)` and allows the rest.
- The handler is attached per window inside `createWindow` (`electron/main.ts:876`), not on `app.on('web-contents-created')` as in the checklist example. Every window comes from `createWindow` (boot, menu, activate: `electron/main.ts:1003,1005,1007`), and no `WebContentsView` or `BrowserView` is created (grep), so no `webContents` lacks the handler today.

## Item 14. Disable or limit creation of new windows

Checklist: https://www.electronjs.org/docs/latest/tutorial/security#14-disable-or-limit-creation-of-new-windows. API: `contents.setWindowOpenHandler` (https://www.electronjs.org/docs/latest/api/web-contents#contentssetwindowopenhandlerhandler).

Applies. Verdict: meets.

- `setWindowOpenHandler` returns `{ action: "deny" }` for every request (`electron/main.ts:871-875`), after emitting `NAVIGATION_BLOCKED` with the target's kind.
- The renderer asks for new windows in two places: `window.open(target, "_blank")` at `web/app/editor/links.ts:41` (only for `http(s)` targets, `web/app/editor/links.ts:40`) and `<a target="_blank">` at `web/reveal/transcript/AuthPromptCard.tsx:70`. Both reach the handler.
- Windows opened by File > New Window come from the app's own `createWindow` (`electron/main.ts:714`), not from page content.

## Item 15. Do not use `shell.openExternal` with untrusted content

Checklist: https://www.electronjs.org/docs/latest/tutorial/security#15-do-not-use-shellopenexternal-with-untrusted-content. API: https://www.electronjs.org/docs/latest/api/shell#shellopenexternalurl-options.

Applies. Verdict: meets, with a note.

- Two call sites, both in `createWindow`: `electron/main.ts:873` (window-open handler) and `electron/main.ts:879` (`will-navigate`). Both run only when `isExternal(url)` is true, and `isExternal` is true only for `http://` or `https://` URLs on an origin other than the app's (`electron/main.ts:863-866`). A `file:`, `smb:`, `ms-...:` or custom-scheme URL never reaches `openExternal`.
- `menu.ts` has no `openExternal` call (grep). Deep links (`electron/main.ts:699-711`) are forwarded to the renderer as text and never opened.
- Note: the checklist example defers the call with `setImmediate` (checklist line 676); `electron/main.ts:873` calls it inline. The checklist does not state a reason, and no gap is recorded for it.

## Item 16. Use a current version of Electron

Checklist: https://www.electronjs.org/docs/latest/tutorial/security#16-use-a-current-version-of-electron. Support policy: https://www.electronjs.org/docs/latest/tutorial/electron-timelines (the latest 3 stable releases are supported).

Applies. Verdict: not met.

- `package.json:53` pins `"electron": "^44.9.1"`; `package-lock.json` resolves `node_modules/electron` to 44.9.1.
- The npm registry on 2026-12-04 lists `latest` as 45.6.1 and the `44-x-y` line at 44.12.1 (https://registry.npmjs.org/electron). The app is three patch releases behind inside major 44 and one major behind the latest.
- Major 44 is inside the three-release support window (45, 44, 43). The item asks for the latest version and for an update as soon as a new major is released; neither holds.

## Item 17. Validate the `sender` of all IPC messages

Checklist: https://www.electronjs.org/docs/latest/tutorial/security#17-validate-the-sender-of-all-ipc-messages. API: `IpcMainEvent.senderFrame` (https://www.electronjs.org/docs/latest/api/structures/ipc-main-event) and `WebFrameMain.origin` (https://www.electronjs.org/docs/latest/api/web-frame-main#frameorigin-readonly).

Applies. Verdict: not met.

- Five handlers in `electron/main.ts`: `ipcMain.on("native:signal")` (line 339), `ipcMain.on("native:signals")` (347), `ipcMain.on("native:close-window")` (1055), `ipcMain.handle("native:open-record")` (1062), `ipcMain.handle("native:pick-folder")` (1078).
- Gap: none reads `event.senderFrame` or compares an origin. Each resolves the window with `BrowserWindow.fromWebContents(event.sender)` and acts (`electron/main.ts:340,348,1056,1063,1079`), which identifies the window, not the frame.
- The two `handle` calls open native dialogs (`dialog.showOpenDialog`, `electron/main.ts:1064,1080`) and return a chosen path to the sender. The two `signal` handlers append the received record to the trace file (`electron/main.ts:329-338`).
- Mitigating fact, not a pass: the app has no iframe, `<webview>` or second origin (items 11, 12, 14), so only the main frame of the loopback origin can send.

## Item 18. Avoid the `file://` protocol; prefer custom protocols

Checklist: https://www.electronjs.org/docs/latest/tutorial/security#18-avoid-usage-of-the-file-protocol-and-prefer-usage-of-custom-protocols. API: `protocol.handle` (https://www.electronjs.org/docs/latest/api/protocol#protocolhandlescheme-handler).

Applies. Verdict: meets the risk the item names; the custom-protocol half is replaced.

- No window loads a `file://` page: the only loads are `win.loadURL("http://127.0.0.1:...")` (`electron/main.ts:882,788`); a grep of `electron/*.ts` for `loadFile` and `file://` finds none.
- No `protocol.handle` or `registerSchemesAsPrivileged` call exists. `app.setAsDefaultProtocolClient(IDENTITY.scheme)` (`electron/main.ts:897`) registers the `substrate://` link scheme with the OS for deep links; it serves no page.
- The pages come from the backend over loopback HTTP instead of a custom protocol. Navigation to `file:` is not blocked (item 13), which is the item 13 gap, not a `file://` page load.

## Item 19. Check which fuses you can change

Checklist: https://www.electronjs.org/docs/latest/tutorial/security#19-check-which-fuses-you-can-change. Doc: https://www.electronjs.org/docs/latest/tutorial/fuses.

Applies to the packaged app. Verdict: not met.

- `electron-builder.config.js` has no `electronFuses` key (grep; the key exists in electron-builder's schema, `node_modules/app-builder-lib/scheme.json:9282`), and a grep for `fuse` in `package.json`, `scripts/` and `electron-builder.config.js` finds no use of `@electron/fuses` or `flipFuses`.
- Gap: every fuse stays at Electron's default. `runAsNode` defaults to Enabled (`docs/tutorial/fuses.md`, "runAsNode"), and the checklist names `runAsNode` and `nodeCliInspect` as the ones that let an external script run commands through the application (checklist lines 809-811).
- Deciding which fuses the app can turn off (the main process uses `child_process.spawn`, `electron/main.ts:592`, not `fork`, which the `runAsNode` entry says needs the fuse) is the follow-up card's work.

## Item 20. Do not expose Electron APIs to untrusted web content

Checklist: https://www.electronjs.org/docs/latest/tutorial/security#20-do-not-expose-electron-apis-to-untrusted-web-content. API: https://www.electronjs.org/docs/latest/api/context-bridge.

Applies. Verdict: meets.

- `electron/preload.ts:57-81` exposes one object, `native`, holding `platform` (a string), `isElectron`, and wrapper functions. No `ipcRenderer` or its methods is exposed.
- The menu and deep-link subscriptions follow the checklist's "Good" pattern: `ipcRenderer.on(channel, (_e, p) => dispatch(...))` drops the `IpcRendererEvent` before any page callback runs (`electron/preload.ts:26-41`); `onMenuCommand` and `onDeepLink` register a callback in a set and return an unsubscribe function (`electron/preload.ts:60-67`).
- The send paths each fix their channel: `native:close-window` (70), `native:pick-folder` (73), `native:open-record` (74), `native:signal` (76), `native:signals` (80). The page cannot choose a channel.
- Note: the page's arguments to `signal` and `signalBatch` pass unvalidated to main (`electron/preload.ts:76,80`); that is item 17's receiving side.

## Gaps, for their own cards

1. Item 5: no `setPermissionRequestHandler` (and no `setPermissionCheckHandler`) on the default session.
2. Item 13: `will-navigate` allows every non-`http(s)` scheme (`electron/main.ts:863,877`).
3. Item 16: Electron 44.9.1 installed; 44.12.1 and 45.6.1 exist.
4. Item 17: `native:signal`, `native:signals`, `native:close-window`, `native:open-record`, `native:pick-folder` do not check `senderFrame`.
5. Item 19: no fuses flipped in `electron-builder.config.js`.

Items 8, 9, 10 and 14 to 15 and 18 to 20 hold with no gate behind them. The `getLastWebPreferences` read that sprint 637's gate performs also returns `allowRunningInsecureContent`, `experimentalFeatures`, `enableBlinkFeatures` and `webviewTag`, so extending that gate to items 8 to 11 needs no new probe.

This review is redone when `electron/main.ts` or `electron/preload.ts` changes (plan card F1 puts that trigger in the runbook).
