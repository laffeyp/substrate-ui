# SIGNAL_REPORT — Sprint 615

Logs: `runs/packaged/sprint-615-<stamp>/` (the folder is the one named `sprint-615-*` under `runs/packaged/`; `00`..`06` logs, `emit-before/`, `emit-after/`). `emit-before` here is the tree after sprint 614; the cumulative comparison against `HEAD`'s emit (sprint 614's `emit-before`) is log `05`.

## 1. Observed

### scope_confirmation

`electron/menu.ts` (8 TS7006) and `electron/preload.ts` (7 TS7006) were fixed with parameter annotations only, so the JavaScript for both is unchanged. No `as` assertion was needed in either file.

### work_performed

- `menu.ts`: `send(win: BrowserWindow | null, command: string, payload?: unknown)`; `buildTemplate(getWin: () => BrowserWindow | null, newWindow: () => void)`; `installMenu(getWin, newWindow, sent?: (command: string, win: BrowserWindow) => void)`. Import became `import { Menu, type BrowserWindow } from "electron"` (type-only specifier, erased).
- `preload.ts`: `dispatchMenu(command: string, payload: unknown)`, `dispatchDeepLink(url: string)`, `onMenuCommand: (cb: (command: string, payload: unknown) => void)`, `onDeepLink: (cb: (url: string) => void)`, `signal: (record: unknown)`, `signalBatch: (records: unknown[])`.
- Ran both `diff -r` comparisons and the strict grep.

### signal_trace

```
(no signals; emitted JavaScript identical)
```

### signal_trace_tags

- (none)

## 2. Expected

No tag changes (card signal contract). `menu.js` and `preload.js` must equal the `HEAD` emit.

## 3. Delta

### dual_contract_self_grade

**signal contract:** emitted JavaScript unchanged for every file in `electron/` [pass].

**artifact contract:**

- `npx tsc -p electron --outDir .../emit-before` (after 614): exit 0 (`01`).
- `npx tsc -p electron --strict --noEmit 2>&1 | grep -E '^electron/(menu|preload).ts'`: prints nothing; grep exit 1 (`02`) [pass]. The remaining strict errors in `electron/` are the 3 in `build_commits.ts` (sprint 616).
- `npx tsc -p electron --outDir .../emit-after`: exit 0 (`03`).
- `diff -r emit-before emit-after`: exit 0, empty (`04`) [pass].
- `diff -r <sprint-614 emit-before = HEAD> emit-after`: exit 0, empty (`05`) [pass].
- `npx tsc -p electron --noEmit` (non-strict): exit 0 (`06`).
- No new `any`: `grep -c ': any\b\|<any>\|as any'` is 2 for `menu.ts` and 2 for `preload.ts`, the same as before (existing `win: any` in `onSent`, `template as any`, and `Set<any>` x2).
- `uvx pre-commit@4.7.0 run --all-files`: NOT RUN. The same command was denied by the session's auto-mode classifier in sprint 614; not retried. Open for the Supervisor.

**overall:** pass on every command that ran; pre-commit not run.

### blackboard_append

Not written (brief forbids). Proposed:

```
- **2026-12-03 built** — Sprint 615 (strict-electron-menu-preload) closed. Files modified: electron/menu.ts, electron/preload.ts; created: process/signal_reports/sprint-615-report.md. Dual contract: pass except `uvx pre-commit` not run (denied by the session classifier). Emit of menu.js and preload.js identical to HEAD. 0 `as` assertions added.
```

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** no signals fired; emit diff empty.

**Observations:**

- **Card claim holding as written:** all 15 errors were parameter annotations; no assertion needed.
- **Vocabulary gap / payload anomaly:** none.
- **Existing looseness left as is (not strict errors, not in scope):** `menu.ts` line 24 `win: any` in `onSent`, line 184 `template as any`, and `preload.ts` `new Set<any>()` x2. All four are explicit `any`, pre-existing, and the card forbids only introducing `any`.
- **Type sources agree with the renderer:** `onMenuCommand`/`onDeepLink` callback types equal the ones the window declares at `web/reveal.ts:94-95`; `signal`/`signalBatch` argument types mirror `web/vm/instrumentation/sdd.ts:84` (`SignalRecord`, narrowed here to `unknown`, because main validates with `Array.isArray` and an object check at `main.ts` `native:signals` and `writeWindowRecord`).

**Dispositions:** no observation needs action beyond the pre-commit note.

### status_and_blockers

`status: complete-partial; deferred: uvx pre-commit@4.7.0 run --all-files not run (denied by the session classifier); re-visit: Supervisor runs it`

### artifact_payloads

#### Documentation and `.d.ts` lines relied on

- typescriptlang.org/tsconfig: `noImplicitAny` (7006). typescriptlang.org/docs/handbook/2/basic-types.html: "Type annotations never change the runtime behavior of your program". Fetched 2026-12-03.
- `node_modules/electron/electron.d.ts`: `5451` `BrowserWindow.fromWebContents(...): (BrowserWindow) | (null)`, `5459` `getFocusedWindow(): (BrowserWindow) | (null)` (so the window getter is `BrowserWindow | null`); `9327` `ipcRenderer.send(channel: string, ...args: any[])`; `9274` `ipcRenderer.on(channel, listener: (event: IpcRendererEvent, ...args: any[]) => void)`; `9561` `Menu.buildFromTemplate(template: Array<MenuItemConstructorOptions | MenuItem>)`.
- `electron/main.ts` call site (sprint 614): `installMenu(currentWindow, () => createWindow(...), (command: string, win: BrowserWindow) => ...)`, which fixes the shapes of `getWin`, `newWindow`, and `sent`.

#### Fixes

| File:line (HEAD) | Error | Added type | Source |
|---|---|---|---|
| menu.ts:26 x3 | TS7006 | `win: BrowserWindow \| null`, `command: string`, `payload?: unknown` | body: `win && !win.isDestroyed()`, `"menu:" + command`; `webContents.send` takes any args |
| menu.ts:33 x2 | TS7006 | `getWin: () => BrowserWindow \| null`, `newWindow: () => void` | `main.ts` `currentWindow`; `() => createWindow(...)` |
| menu.ts:181 x3 | TS7006 | same two plus `sent?: (command: string, win: BrowserWindow) => void` | `if (sent) onSent = sent`; `main.ts` callback |
| preload.ts:43 x2 | TS7006 | `command: string`, `payload: unknown` | `web/reveal.ts:94` |
| preload.ts:50 | TS7006 | `url: string` | `web/reveal.ts:95` |
| preload.ts:60, 64 | TS7006 | callback types as above | `web/reveal.ts:94-95` |
| preload.ts:76 | TS7006 | `record: unknown` | `ipcRenderer.send` args are `any[]` |
| preload.ts:80 | TS7006 | `records: unknown[]` | `sdd.ts:84` `signalBatch?: (r: SignalRecord[]) => void` |

`as` assertions added: 0.

#### Edited files

`electron/menu.ts`, `electron/preload.ts` (annotations and one type-only import specifier). No other tracked file changed by this card.
