# REVIEW 2026-12-05 (round 2): Electron's security checklist against `electron/main.ts` and `electron/preload.ts`

Sprint 679 (connection refactor, stage 3). Round 1 is `REVIEW-2026-12-04-electron-security-checklist.md` and is unchanged. This round is a redo because both files changed: sprints 677, 678 and 679 added the window hosts, the service host and a port per link (`electron/main.ts` 1,088 lines to 1,389; `electron/preload.ts` 82 lines to 100). Subject: the 20 numbered items of Electron's security checklist, checked against the worktree at `HEAD` (`9d041be`) plus sprint 679's uncommitted edits. Electron installed: 44.9.1 (`node_modules/electron/package.json`).

## Result

Of 20 items, 13 are met, 2 do not apply, 5 are not met. The counts and the five gaps are round 1's: item 5 (no permission handler), 13 (the navigation filter lets non-`http(s)` URLs through), 16 (Electron is behind), 17 (IPC sender validation) and 19 (no fuses flipped). Item 17 is narrowed and still not met: the one new path that hands out ports validates its sender, and the five handlers round 1 named do not. No item changed verdict. The new surface (ports, utility processes) is not an item of the checklist; the last section records what it adds.

| Item | Subject | Round 1 | Round 2 | Asserted by a gate |
|---|---|---|---|---|
| 1 | Only load secure content | meets | meets | none |
| 2 | Node.js integration off | meets | meets | `electron_security.ts` |
| 3 | Context isolation | meets | meets | `electron_security.ts` |
| 4 | Process sandboxing | meets | meets | `electron_security.ts` |
| 5 | Session permission requests | not met | not met | none |
| 6 | `webSecurity` | meets | meets | `electron_security.ts` |
| 7 | Content Security Policy | meets | meets | `csp_holds.ts` |
| 8 | `allowRunningInsecureContent` | meets | meets | none |
| 9 | Experimental features | meets | meets | none |
| 10 | `enableBlinkFeatures` | meets | meets | none |
| 11 | `<webview>` `allowpopups` | not applicable | not applicable | none |
| 12 | `<webview>` options | not applicable | not applicable | none |
| 13 | Limit navigation | not met | not met | none |
| 14 | Limit new windows | meets | meets | none |
| 15 | `shell.openExternal` | meets | meets | none |
| 16 | Current Electron | not met | not met | none |
| 17 | IPC sender validation | not met | not met, narrowed | none (the probe of sprint 679 reads the port path only) |
| 18 | `file://` and custom protocols | meets | meets | none |
| 19 | Fuses | not met | not met | none |
| 20 | Electron APIs in preload | meets | meets | none |

## Sources and method

- The checklist text and the API pages are the ones round 1 cites (https://www.electronjs.org/docs/latest/tutorial/security; `docs/tutorial/security.md` on the `44-x-y` branch of `electron/electron`). Item numbers 1 to 20 are the same. This round re-reads only what changed; where round 1's text still holds it is not copied, and the item says so.
- The ports tutorial: https://www.electronjs.org/docs/latest/tutorial/message-ports, section "Communicating directly between the main process and the main world of a context-isolated page".
- Typings: `node_modules/electron/electron.d.ts` 44.9.1: `IpcMainEvent.senderFrame: (WebFrameMain) | (null)` (9474), `WebFrameMain.processId` (19813), `routingId` (19610), `WebContents.mainFrame` (19340), `WebContentsDidStartNavigationEventParams.isMainFrame` and `isSameDocument` (24997, 25001).
- Code read in full: `electron/main.ts` (1,389 lines), `electron/preload.ts` (100 lines). Line numbers below are the ones in those files now.
- Registry facts read 2026-12-05 with `npm view electron dist-tags` and `npm view electron versions`.
- Behaviour of the port path was measured by sprint 679's probe, `runs/packaged/sprint-679-20261205T083229/probe.ts` (output beside it, `probe.out` and `results.json`): two windows, three panes, a stranger window, a reload, a host killed.

## Item 1. Only load secure content

Applies. Verdict: meets, with round 1's note. Every window still loads `http://127.0.0.1:<port>/?atom-transcript=1&electron=1` (`electron/main.ts:1163`; the crash-recovery path loads the same origin, `:1069`). The two utility processes load code from the app's own bundle (`window_host/main.js` and `service_host/main.js` under `dist-main/`, `electron/main.ts:720` and `:777`, sprints 677 and 678), not remote content. Stage 8 moves the page to `loadFile`; this item is read again then.

## Item 2. Do not enable Node.js integration for remote content

Applies. Verdict: meets. `nodeIntegration: false` at `electron/main.ts:1012`, in the only `new BrowserWindow` (`:994`). The utility processes are not windows and have Node by design (they hold requests, files and ptys later); no page content runs in them. Asserted by `harness/shakeout/electron_security.ts`.

## Item 3. Enable context isolation

Applies. Verdict: meets. `contextIsolation: true` at `electron/main.ts:1010`. The preload still reaches the page's world only through `contextBridge.exposeInMainWorld` (`electron/preload.ts:75`) and, new in sprint 679, through `window.postMessage` for ports (`electron/preload.ts:68-73`; see the last section). Asserted by `electron_security.ts`.

## Item 4. Enable process sandboxing

Applies. Verdict: meets. `sandbox: true` at `electron/main.ts:1011`. The preload imports only `electron` (`electron/preload.ts:15`), so it loads under the sandbox; the probe's windows ran the new `ipcRenderer.on("host-port", ...)` listener and posted ports to the page with the sandbox on (`getLastWebPreferences()` read by `electron_security.ts`: `sandbox=true`).

## Item 5. Handle session permission requests from remote content

Applies in part. Verdict: not met, as in round 1. No `setPermissionRequestHandler` or `setPermissionCheckHandler` exists (`grep -n setPermission electron/*.ts`: no match; `session` is not imported). Sprint 679 does not touch it.

## Item 6. Do not disable `webSecurity`

Applies. Verdict: meets. `webSecurity: true` at `electron/main.ts:1013`. Asserted by `electron_security.ts`.

## Item 7. Define a Content Security Policy

Applies. Verdict: meets. The policy in `web/reveal.html:13` is unchanged (`connect-src 'self'`) and `csp_holds.ts` still asserts it. Ports are not network requests, and prototype `RESULTS.md` section 6 measured that `connect-src 'none'`, the policy stage 4 sets, does not affect port traffic.

## Items 8, 9, 10. `allowRunningInsecureContent`, experimental features, `enableBlinkFeatures`

Apply. Verdict: meets, no change: none of the three is set in `webPreferences` (`electron/main.ts:1005-1014`). No gate asserts them.

## Items 11 and 12. `<webview>`

Do not apply, no change: `webviewTag` is not set, `web/` has no `<webview>`.

## Item 13. Disable or limit navigation

Applies. Verdict: not met, as in round 1. `will-navigate` (`electron/main.ts:1157-1162`) still prevents only `isExternal(url)` (`:1143`), which is false for every non-`http(s)` scheme. Sprint 679 adds one `did-start-navigation` listener (`:1030`); it observes main-frame navigations to end the old page's port links and prevents nothing.

## Item 14. Disable or limit creation of new windows

Applies. Verdict: meets. `setWindowOpenHandler` returns `{ action: "deny" }` (`electron/main.ts:1152-1156`). The one place main creates a `BrowserWindow` is `createWindow` (`:994`); the new `windows` table (`:855`) is filled there and nowhere else.

## Item 15. Do not use `shell.openExternal` with untrusted content

Applies. Verdict: meets. The two call sites (`electron/main.ts:1154`, `:1160`) run only when `isExternal(url)` is true; unchanged.

## Item 16. Use a current version of Electron

Applies. Verdict: not met. `package.json:68` pins `"electron": "^44.9.1"`, installed 44.9.1. On 2026-12-05 the registry's `latest` is 45.6.1 and the `44-x-y` line is at 44.12.1 (round 1, 2026-12-04: the same two numbers). The app is three patch releases behind inside major 44 and one major behind. The bridge mapping for sprints 677 to 681 (`WORKING_AGREEMENT.md`, "Electron 44.9.1: utility processes and ports") is written against 44.9.1; an upgrade re-reads it.

## Item 17. Validate the `sender` of all IPC messages

Applies. Verdict: not met, narrowed. Checklist: https://www.electronjs.org/docs/latest/tutorial/security#17-validate-the-sender-of-all-ipc-messages.

What changed:
- New: `senderWindow(event)` (`electron/main.ts:869`). It returns a window only when the message's `event.sender` is the `webContents` of a window in main's own `windows` table (filled by `createWindow`, `:1018`), `event.senderFrame` is that window's main frame (equal `processId` and `routingId` to `event.sender.mainFrame`), and `new URL(frame.url).origin` equals `http://127.0.0.1:<serverPort>`. Any other sender, a destroyed frame (`senderFrame` null) or an unparsable URL gives `null`.
- It is applied at one place: `noteWindowRecord` (`:968`, called from `native:signal` `:342` and `native:signals` `:352`), before main makes a port for a PANE_OPENED record. A port is therefore posted only to a `webContents` main created. Measured in the probe: a window main did not create, loaded at the app's own origin with the app's preload, sent a PANE_OPENED record through `window.native.signalBatch` and received 0 ports in 1.5 s; no PORT_OPENED names its window id.
- The same validator gives the checklist's recommended check (sender frame and origin) for this path; it also checks the table, which a frame check alone does not.

What did not change, and stays the gap:
- The five handlers round 1 named: `ipcMain.on("native:signal")` (`:339`), `ipcMain.on("native:signals")` (`:348`), `ipcMain.on("native:close-window")` (`:1356`), `ipcMain.handle("native:open-record")` (`:1363`), `ipcMain.handle("native:pick-folder")` (`:1379`). None reads `senderFrame` for its own work. The two `signal` handlers still write a record from any sender into the trace (`writeWindowRecord`, with window id `null` for a sender outside a `BrowserWindow`). Round 1's mitigating fact still holds, and the probe's stranger window shows it is not hypothetical: a window with the app's preload on the app's origin can call all five.
- Closing the gap is the follow-up card round 1 lists (gap 4); `senderWindow` is the check that card can reuse.

## Item 18. Avoid the `file://` protocol; prefer custom protocols

Applies. Verdict: meets the risk the item names. No window loads a file page (`loadFile` and `file://` appear only in comments and in `senderWindow`'s origin test, which accepts only the loopback origin). Stage 8's move to `loadFile` re-opens this item; its card states which origin `senderWindow` then expects.

## Item 19. Check which fuses you can change

Applies to the packaged app. Verdict: not met, as in round 1: `electron-builder.config.js` has no `electronFuses` and nothing under `scripts/` or `package.json` uses `@electron/fuses`. Utility processes are started with `utilityProcess.fork`, which `runAsNode` does not govern; the follow-up card that decides the fuses reads `runAsNode` against `main.ts`'s `child_process.spawn` of the daemon (`:593`) as round 1 says.

## Item 20. Do not expose Electron APIs to untrusted web content

Applies. Verdict: meets. `window.native` (`electron/preload.ts:75-99`) holds the same members as in round 1: `platform`, `isElectron`, `onMenuCommand`, `onDeepLink`, `closeWindow`, `pickFolder`, `openRecordDialog`, `signal`, `signalBatch`. Sprint 679 adds nothing to it. The channels the page can cause main to receive are the same five. The new `ipcRenderer.on("host-port", ...)` (`:68`) runs in the preload and drops the `IpcRendererEvent` before anything reaches the page: it forwards `{ link, window, pane }` copied field by field (a meta object main sent cannot smuggle other fields through) and the transferred ports.

## Not on the checklist: ports and the utility processes

What sprints 677 to 679 add, read for the same concerns the checklist raises:

- **Who gets a port.** Only a window main created, from a PANE_OPENED record sent by that window's main frame at the app's origin (item 17 above). A page cannot ask for another window's port: each window's links go to that window's host (`windowHosts.get(windowId)`), and the host's end of a pane link is held by that window's host only.
- **What a page can cause.** The pane id in a PANE_OPENED record is the page's own claim. Main accepts only a non-negative safe integer, ignores a second PANE_OPENED for a pane already linked, and holds at most 64 links per window (`MAX_PANE_LINKS_PER_WINDOW`, `:853`, eight times the window's `MAX_PANES`), so a page that sends records for ids it never opens cannot grow main's table or its channels without bound. The cap was not exercised in the probe.
- **The ports reach the page by `window.postMessage(..., "*", ports)`** (`electron/preload.ts:72`), the tutorial's route and the only one the prototype found to work in this app's sandboxed, context-isolated page. The message carries a `MessagePort` into the page's world, and any script in the page can post a message of the same shape to itself. The page's listener must take a port only from an event whose `source` is `window` and whose `hostPort` names a link it expects (the preload's header says so). The consumer, card 681, owns that check; nothing in the page reads these messages yet.
- **Closing.** Main cannot close an end it has posted. `PORT_CLOSED` records that main's table dropped the link: its pane closed, its window closed or navigated, or its host ended. The page's end closes when the page closes it or the page goes; the host's `close` event is its signal. The probe measured the page's pane port seeing `close` 1.5 s after its host was killed (`SIGKILL`), and every `PORT_OPENED` in the probe's trace (11) has its `PORT_CLOSED` (11).
- **What the hosts inherit.** Both hosts are forked with `env: { ...process.env, ...STORE_ENV }` (`electron/main.ts:729`, `:783`): the same environment the daemon gets. Nothing in them is reachable from a page except through the ports; the pane and window links answer `ping` only (sprints 677 and 678). Requests come with card 680 and files with stage 5; each of those cards' requests are a new surface to read when they land.

The next redo of this review is due when `electron/main.ts` or `electron/preload.ts` next changes (plan card F1's trigger); cards 681, 682 and the stage 8 page move each change one of them.
