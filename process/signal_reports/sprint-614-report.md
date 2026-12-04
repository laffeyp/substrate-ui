# SIGNAL_REPORT — Sprint 614

Logs: `runs/packaged/sprint-614-20261203T215607/` (`00`..`07` logs, `emit-before/`, `emit-after/`).
Toolchain read from the lockfile and the binary: TypeScript 5.9.3 (`npx tsc -v`), Electron 44.4.5, `@types/node` 22.20.1.

## 1. Observed

### scope_confirmation

`electron/main.ts` had 52 errors under `tsc -p electron --strict` (baseline run before any edit: 70 errors in `electron/`, 52 of them in `main.ts`). Each was fixed with a type annotation or an `as` assertion so the emitted `main.js` is byte-identical to the one compiled from `HEAD`. `electron/tsconfig.json` and every other file are untouched.

### work_performed

- Added `type TraceFile` and annotated the trace helpers (`traceFile`, `drainTrace`, `traceWrite`, `reportLoss`, `writeMainRecord`, `writeWindowRecord`, `gitHead`).
- Typed the module-level state that was implicit `any`: `lastFocused`, `serverProc`, `serverPort`, `pendingDeepLinks`, `appLogPath`; and the rest parameter of `log`.
- Annotated the server-startup functions (`waitForPortReadback`, `pollHealth`, `forwardDeepLink`, `onBackendDied`) and the arrow parameters (`isExternal`, `targetKind`, the `installMenu` callback).
- Resolved 7 `catch (err)` uses of `unknown`, the `stderr.write` forwarding, one `string | undefined` assignment, and two `BrowserWindow | null` arguments with `as` assertions (14 total, listed below).
- Ran the before/after emit comparison and the card's other commands (below).

### signal_trace

No signal fires at runtime in this card; `main.ts`'s emit sites are unchanged and `main.js` is byte-identical (`diff -r` exit 0), so every tag it emits (`APP_BOOTED`, `TRACE_OPENED`, `SERVER_SPAWNED`, ...) is emitted exactly as at `HEAD`.

```
(no signals; emitted JavaScript identical)
```

### signal_trace_tags

- (none)

## 2. Expected

The card's signal contract declares no change to emitted tags. Expected: none fire anew, none lost; the `diff -r` is the check, and it is empty.

## 3. Delta

### dual_contract_self_grade

**signal contract:** emitted JavaScript unchanged [pass].

**artifact contract:**

- `process/signal_reports/sprint-614-report.md` exists [pass].
- `electron/main.ts` modified, annotations and `as` only [pass].
- `grep -c ': any\b\|<any>\|as any' electron/main.ts`: 2 before, 2 after [pass]. The two matches are the existing `{ [key: string]: any }` on `trace` (line 51 now) and the comment "any number of windows" (line 515); none added.
- Commands (log folder `runs/packaged/sprint-614-20261203T215607/`):
  - `npx tsc -p electron --outDir .../emit-before` (HEAD): exit 0 (`01-emit-before.log`).
  - `npx tsc -p electron --strict --noEmit 2>&1 | grep '^electron/main.ts'`: prints nothing; grep exit 1 (`02-strict-main.log`) [pass].
  - `npx tsc -p electron --outDir .../emit-after`: exit 0 (`03-emit-after.log`).
  - `diff -r emit-before emit-after`: exit 0, empty (`04-diff.log`) [pass].
  - `npx tsc -p electron --noEmit` (no `--strict`): exit 0 (`05-noemit-nostrict.log`).
  - `uvx pre-commit@4.7.0 run --all-files`: NOT RUN. The tool call was denied by the session's auto-mode classifier ("Undermining Oversight"); not retried and its hooks not run by hand. Status for this command: open, needs the Supervisor to run it.

**overall:** pass on every command that ran; one command not run (pre-commit).

### blackboard_append

Not written (the brief forbids editing `BLACKBOARD.md`). Proposed entry for the Supervisor:

```
- **2026-12-03 built** — Sprint 614 (strict-electron-main) closed. Files modified: electron/main.ts; created: process/signal_reports/sprint-614-report.md. Dual contract: pass except `uvx pre-commit` not run (denied by the session classifier). Emitted main.js byte-identical to HEAD (diff -r exit 0). 14 `as` assertions added.
```

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** no signals fired; the emit diff is empty, so the vocabulary's reading of `main.js` is the `HEAD` reading.

**Observations:**

- **Payload anomaly / timing surprise:** none.
- **Vocabulary gap:** none.
- **A card claim that did not hold as written:** the card says an `as` assertion is erased. Handbook "Everyday Types" says so ("Like a type annotation, type assertions are removed by the compiler and won't affect the runtime behavior of your code"), but the first attempt `const r = (cond ? record : {}) as T;` emitted `const r = (record && typeof record === "object" ? record : {});` (`main.js` line 451): the parentheses around the conditional survived. `diff -r` exit 1 caught it. Fixed by moving the assertion onto the bare identifier inside the branch and annotating the variable (`const r: T = cond ? record as T : {};`), which emits with no parentheses. `(err as Error).message` and `x as T` on an identifier do emit with no parentheses (diff empty). The rule for later cards: an assertion around a compound expression can leave parentheses; the `diff -r` is the check.
- **Behavior note, not changed:** `native:open-record` and `native:pick-folder` call `dialog.showOpenDialog(win, ...)` where `win` is `BrowserWindow | null` (`electron.d.ts:5451`, `fromWebContents(...): BrowserWindow | null`), and the same handlers write `win ? win.id : null`, so main already treats `null` as possible. The overloads accept only `BaseWindow` or none (`electron.d.ts:7857`, `:7887`). The `as BrowserWindow` makes the existing call type-check; it does not make `null` impossible. Recorded for the Supervisor.

**Dispositions:** the parentheses finding: resolved-here. The `showOpenDialog` null: recorded (behavior kept; a runtime fix is outside this card).

### status_and_blockers

`status: complete-partial; deferred: uvx pre-commit@4.7.0 run --all-files not run (denied by the session classifier); re-visit: Supervisor runs it`

### artifact_payloads

#### Documentation and `.d.ts` lines relied on

- typescriptlang.org/tsconfig: `strict` ("equivalent to enabling all of the strict mode family options"), `noImplicitAny` (7006), `useUnknownInCatchVariables` (catch variable is `unknown`, "you cannot guarantee that the object being thrown is a Error subclass"), `alwaysStrict`. Fetched 2026-12-03.
- typescriptlang.org/docs/handbook/2/everyday-types.html: type assertions removed by the compiler. typescriptlang.org/docs/handbook/2/basic-types.html: "Type annotations never change the runtime behavior of your program".
- `node_modules/electron/electron.d.ts`: `5451` `static fromWebContents(webContents: WebContents): (BrowserWindow) | (null)`; `5459` `static getFocusedWindow(): (BrowserWindow) | (null)`; `7857` `showOpenDialog(window: BaseWindow, options: OpenDialogOptions)`; `7887` `showOpenDialog(options: OpenDialogOptions)`.
- `node_modules/@types/node/stream.d.ts`: `864` `write(chunk: any, callback?: ...)` and `875` `write(chunk: any, encoding: BufferEncoding, callback?: ...)`, the two overloads that a forwarded `...rest` cannot select between.
- `node_modules/@types/node/child_process.d.ts`: `85` `class ChildProcess`; `124`/`137` `stdout`/`stderr: Readable | null` (why `serverProc` is typed `ChildProcessByStdio<null, Readable, Readable>`, `:601`, the type `spawn` returns for `stdio: ["ignore","pipe","pipe"]`); `554` `on(event: "exit", listener: (code: number | null, signal: NodeJS.Signals | null) => void)`.
- `node_modules/typescript/lib/lib.es5.d.ts`: `1342` `pop(): T | undefined`; `1374` `shift(): T | undefined`.

#### Fixes by line (line numbers are in `HEAD`'s file)

| Line | Error | Fix | Source of type |
|---|---|---|---|
| 48 | (support) | `type TraceFile` added above `trace` | shape of the object `traceFile` builds, lines 53 |
| 50 | TS7006 | `name: string` | `path.join` argument |
| 66 | TS7006 | `f: TraceFile` | the type above; one `as string` on `f.queue.shift()` (TS2345 follows once `f` is typed) |
| 78 | TS7006 x2 | `name: string`, `record: unknown` | `JSON.stringify` takes any value |
| 120 | TS7006 x2 | `name: string`, `wrote: boolean` | `traceWrite` returns `boolean` |
| 183 | TS7006 x4 | `tag: Signal`, `payload: SignalPayloads[Signal]`, `windowId: number \| null`, `wall: string` | `signals.gen.ts` `Signal`, `SignalPayloads`; callers at 174, 255 |
| 206 | TS7006 x2 | `dir: string`, `paths: string[]` | `spawnSync` args |
| 241, 384, 441, 476, 492, 983, 993 | TS18046 x7 | `(err as Error).message` | `useUnknownInCatchVariables` |
| 326 | TS7006 x2 | `windowId: number \| null`, `record: unknown` | callers 338, 348 |
| 487 | TS2345 | `origWrite` asserted as `(chunk: string \| Uint8Array, ...rest: unknown[]) => boolean` | `stream.d.ts:864,875` |
| 514, 518 | TS7034, TS7005 | `let lastFocused: BrowserWindow \| null` | `electron.d.ts:5459` |
| 521, 543, 1037 | TS7034, TS7005 | `let serverProc: ChildProcessByStdio<null, Readable, Readable> \| null` | `child_process.d.ts:601`; imports `type ChildProcessByStdio` and `type Readable` (type-only; erased) |
| 522, 634, 669 x2, 785, 862, 879 | TS7034, TS7005 | `let serverPort: number \| null` | assigned `Number(match[1])` |
| 530, 849 | TS7034, TS7005 | `const pendingDeepLinks: string[]` | pushes `url` strings |
| 532 | TS7019 | `...args: unknown[]` | `args.join` |
| 623 | TS2322 | `lines.pop() as string` | `lib.es5.d.ts:1342`; `split("\n")` always returns at least one element |
| 666 | TS7006 | `deadline: number`; `new Promise<number>` | `Date.now()`; `pollHealth(port: number)` consumes it |
| 677 | TS7006 x2 | `port: number`, `deadline: number` | `http.get({ port })` |
| 696 | TS7006 | `raw: string` | callers pass `open-url`'s `url` and a string-narrowed `argv` entry |
| 859, 867 | TS7006 x2 | `url: string` | `setWindowOpenHandler({ url })`, `will-navigate` url |
| 919, 944 | TS7034, TS7005 | `let appLogPath: string \| null` | `setupLogFile()` returns a path or `null` |
| 942 | TS7006 x2 | `code: number \| null`, `signal: NodeJS.Signals \| null` | `child_process.d.ts:554` |
| 1002 | TS7006 x2 | `command: string`, `win: BrowserWindow` | `menu.ts` `onSent` shape; `win.id` read |
| 1061, 1077 | TS2345 x2 | `win as BrowserWindow` | `electron.d.ts:7857`; see behavior note |
| (326, support) | TS2345 follow-on | `checkRecord(rec as CheckedRecord)` and `record as Partial<CheckedRecord> & { proc_seq?: unknown }` | `invariants.ts` `CheckedRecord`; the window's record is typed `unknown` at the IPC edge |

Count of errors in `main.ts`: 52 before, 0 after.

#### `as` assertions added: 14

1. `f.queue.shift() as string` (drainTrace): length was checked non-zero on the line above.
2. to 8. `(err as Error).message` x7: caught values are `unknown`; every site reads `.message`, as before.
9. `record as Partial<CheckedRecord> & { proc_seq?: unknown }` (writeWindowRecord): the IPC body is unchecked; the `typeof record === "object"` test just before it already narrows it.
10. `rec as CheckedRecord` (writeWindowRecord): the window's record carries `name`; the spread of an unknown-shaped record cannot prove it.
11. `process.stderr.write.bind(process.stderr) as (chunk, ...rest) => boolean` (setupLogFile): the wrapper forwards whatever arguments it received; `write`'s two overloads cannot take a forwarded union.
12. `lines.pop() as string`: `split` returns at least one element.
13. and 14. `win as BrowserWindow` x2: see the behavior note.

No `any` added: `grep -c ': any\b\|<any>\|as any' electron/main.ts` is 2 before and 2 after (the existing `trace` map).

#### Edited file

`electron/main.ts` (diff: 39 insertions, 36 deletions; `git diff -- electron/main.ts`). Unchanged by this card: every other file in `electron/`.
