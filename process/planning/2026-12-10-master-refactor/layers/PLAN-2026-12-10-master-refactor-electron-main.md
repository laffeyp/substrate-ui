# PLAN — the master refactor, layer 5: Electron main

*2026-12-10. A layer plan under `PLAN-2026-12-10-master-refactor.md`, bound by its goal, principles,
layers, nouns and the rulings of its section 6. Replaces the earlier draft of this file, which was
checked line by line against the code and corrected where noted ("draft said").*

**Read in full: 5 of 5 files** of `../coverage/reading/part-electron-main-1.txt`, each with one `Read` and no
range: `electron/build_commits.ts` (20 lines), `electron/invariants.ts` (395), `electron/main.ts`
(1,727), `electron/menu.ts` (191), `electron/preload.ts` (106). Also read in full: the master plan
(154 when first written; re-read at 189 lines with rulings 1-18 for the review amendments), the draft of this file (144), and the eight other layer plans (agent library 161, building
blocks 399, controller 345, daemon 310, hosts and workspace 168, orchestration 426, substrate tests
482 and test harness 452, each of the last two in two consecutive reads because the tool cut them). Outside the part, one grep confirmed what three specs load
(`web/app/__tests__/build_commits.spec.ts:13`, `invariants.spec.ts:18`) and `package.json:7`
(`"main": "dist-main/main.js"`).

## 0. What the layer is

Electron's main process. It owns six things: the trace (main's records, each window's records, the
server's records read back, and the runtime checker over all three), the daemon's process, the two
kinds of host process and their restarts, the ports between pages and hosts, the windows, and the
app's ends (quit, deep links, native dialogs, the menu). It holds no Run, Input, Workspace or View
of a record and relays no byte of a stream or a file.

Today it is one file that does its work at import. Read in full, `main.ts` registers at top level:
`process.on` ×2 (312, 315), `app.on` ×7 (325; 396 inside the `SUBSTRATE_HOME` branch; 1517; 1528
inside the lock branch; 1644; 1677; 1690), `ipcMain.on` ×4 (345, 353, 1301, 1694), `ipcMain.handle`
×2 (1701, 1717), `setInterval` (177), and it runs `fs.readFileSync` of `identity.json` (365),
`app.setName` (372), `app.setPath` ×2 and `setAppLogsPath` (398–401), `probeShellPath()` (461),
`setAsDefaultProtocolClient` (1516), `requestSingleInstanceLock` (1524) and `app.whenReady` (1592).
The draft counted `app.on` ×6; it is 7. `activate` (1633) is registered inside `whenReady`, after
the health check passed.

Two places write another owner's state today, and the target removes both: `createWindow` writes
`trace.windowsOpened` (1312), and `spawnServer` writes `trace.serverLost`, `trace.lost` and
`trace.serverExitCode` (596, 642–643, 664).

## 1. The target

Paths under `substrate-ui/`. Each module under 500 lines at 100 columns. The estimates are
guesses, not rewraps: 284 of `main.ts`'s 1,727 lines run past 100 columns and a mechanical rewrap
gives 2,023 lines; `createWindow` (1311-1506) alone rewraps to 217, against the 210 budgeted for
rows 35-37 here. No row is expected near 500; each move card measures its rows. "May import" lists project modules; `electron`, `node:*`
and `electron/signals.gen.ts` are allowed throughout `electron/main/` except `invariants/`.

| # | Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|---|
| 1 | `electron/main.ts` | entry | the one statement that runs at import: it calls `startApplication()`, so every other module loads with no effect and check 1's runtime gate can load `application` alone | none | `main/application` | 10 |
| 2 | `electron/main/application.ts` | composition root | the order of boot: identity, log file, trace, PATH, service host, daemon, first window, menu; which owner is handed to which | none (owners held in locals) | every `electron/main/` module | 220 |
| 3 | `electron/main/install_identity.ts` | install identity | which `identity.json` row this install is, the app name, the store the daemon and hosts use, where a `SUBSTRATE_HOME` run keeps logs and profile (main.ts 360–403) | the app's name and paths, once | none | 80 |
| 4 | `electron/main/login_path.ts` | login shell PATH | the marker-bracketed `-ilc` probe with its 5 s kill, and when it replaces launchd's PATH (425–471) | `process.env.PATH` | none | 60 |
| 5 | `electron/main/log_file.ts` | log file | the packaged stderr tee into `<logs>/substrate.log` (473–504) | the stderr write wrapper | none | 45 |
| 6 | `electron/main/build_commits.ts` | build commits | where a build's commits come from: `Info.plist` packaged, `git` with the `+dirty` rule in source | none | none | 50 |
| 7 | `electron/main/trace/trace_files.ts` | trace file | queued append, one write in flight per file, the window-file test cap, loss counts, the synchronous seal at quit (49–125) | `TraceFile` per name; written and lost totals | none | 120 |
| 8 | `electron/main/trace/trace.ts` | trace | the record context (boot id, process, `proc_seq`, wall, window id); records held before open; opening and closing records; the guard that keeps `INVARIANT_BROKEN` unchecked; `noteWindowOpened()`, `noteServerLoss(total)`, `noteServerExit(code)`; stamping a window's records (333–358, former row 14) | `opened`, `closed`, `held`, `mainSeq`, `windowSeq`, `windowsOpened`, `serverLost`, `serverExitCode` | `trace/trace_files`, `trace/previous_boot`, `trace/server_record_follower`, `invariants/checker`, `build_commits` | 240 |
| 9 | `electron/main/trace/previous_boot.ts` | previous boot | rule S2: the boot before ended with `APP_QUIT_COMPLETED`, read from the last 64 KiB of its `main.jsonl` (269–301) | none | none | 45 |
| 10 | `electron/main/trace/server_record_follower.ts` | Follower of `server.jsonl` | reading a growing file from a cursor, holding a cut line as bytes (147–175) | `offset`, `rest`, `reading` | none | 60 |
| 11 | `electron/main/trace/faults.ts` | fault | a main exception, a rejection warning and a gone child process as records with no message text (303–331) | none | `trace/trace`, `trace/vocabulary_spellings` | 50 |
| 12 | `electron/main/trace/vocabulary_spellings.ts` | vocabulary spelling | Electron's reason strings onto the vocabulary's spellings (`asEnum`, `errorClass`) | none | none | 25 |
| 13 | `electron/main/hosts/service_reports.ts` | service host report | which file-service tags main writes for the service host, each payload checked field by field, and only for a window main created (941–1044, EM-D6) | none | `trace/trace`, `windows/window_table` | 140 |
| 14 | (merged into row 8) | window record | stamping a window's records with `windowSeq` and passing each to the checker in order (333–358) is the trace's record context; row 8 takes it | — | — | — |
| 15 | `electron/main/invariants/checked_record.ts` | checked record | `CheckedRecord`, `Broken`, `RECENT`, `tagOf`, `paneOf`, `isWindow` (invariants.ts 79–140) | none | `signals.gen` only | 60 |
| 16 | `electron/main/invariants/checker.ts` | runtime checker | the order the rule families run in for one record, the server record's early return, the recent window an `INVARIANT_BROKEN` carries | `recent`, `started`, `quitting` | the four rule modules, `checked_record` | 130 |
| 17 | `electron/main/invariants/timing_rules.ts` | wait | T1, T2, T3, T5, T6: a wait opened by a record, ended by its answer, its pane's or window's end, the server's exit, or the quit (158–237) | `waits` | `checked_record` | 110 |
| 18 | `electron/main/invariants/progress_watchdog.ts` | progress watchdog | T4 per pane: appended and answered high-water seqs, last progress, one break per stall (169–184, 297–323) | per-pane T4 fields | `checked_record` | 90 |
| 19 | `electron/main/invariants/pane_rules.ts` | pane rule | S3, S4, S5, S6, S8 (pane), S10, S11, E8 over one pane's state (274–390) | `panes` | `checked_record` | 170 |
| 20 | `electron/main/invariants/server_pairing.ts` | server pairing | S1, S7, S8 (counts), S9 (240–272) | `serverPorts`, the six counters | `checked_record` | 80 |
| 21 | `electron/main/daemon_process.ts` | daemon process | launch (packaged interpreter or `uv run`, its environment), stdout lines (port, trace losses), exit, the group kill with 45 s grace (405–423, 506–676); the app page's origin is the daemon's address, so its two URLs (1402, 1501) and whether a URL is the app's (1122, 1128, 1484) live here (former row 23) | `process`, `port`, `exited`, `stopRequested`, `spawnedAt`, `up`, line buffers | `trace/trace`, `install_identity` | 225 |
| 22 | `electron/main/daemon_readiness.ts` | readiness | port readback wait (5 s), health poll (15 s, 200 ms) (678–706) | none | none | 50 |
| 23 | (merged into row 21) | page address | the origin is the daemon's port; row 21 answers it | — | — | — |
| 24 | `electron/main/hosts/host_process.ts` | host process | the shared lifecycle of a utility process: fork, pid on `spawn`, `onSpawn` queue, stop reason, `exited`, bounded wait | each host record's fields | none | 90 |
| 25 | `electron/main/hosts/window_hosts.ts` | window host table | one host per window; release, then kill after 1 s; the live set quit waits on (722–788) | `windowHosts`, `liveWindowHosts` | `hosts/host_process`, `hosts/held_requests`, `trace/trace` | 120 |
| 26 | `electron/main/hosts/service_host.ts` | service host | the one service host: fork, stop, exit (890–930, 1046–1057) | `serviceHost` | `hosts/host_process`, `hosts/service_reports`, `trace/trace` | 80 |
| 27 | `electron/main/hosts/restart_budget.ts` | restart budget | 5 restarts per host per 60 s (840–857) | `restartsAt` | none | 30 |
| 28 | `electron/main/hosts/held_requests.ts` | held request | requests a host cancelled with no page to hear, held until the window closes or its page loads, written as `REQUEST_CANCELLED` (790–838) | `unheard` | `trace/trace`, `trace/vocabulary_spellings` | 75 |
| 29 | `electron/main/hosts/host_supervisor.ts` | supervisor | what a host's exit causes (restart or not, which links close, which are posted again); the ordered stop at quit and at backend death (859–888, 1059–1065) | none | `hosts/*`, `ports/*`, `windows/window_table` | 120 |
| 30 | `electron/main/ports/link_table.ts` | link | which links each window holds, the 64-link bound, `PORT_CLOSED` for each link dropped (1090–1111, 1216–1296) | `windowLinks` | `trace/trace`, `hosts/host_process` (type) | 140 |
| 31 | `electron/main/ports/link_posting.ts` | port | a `MessageChannelMain` per link, posted once its hosts have spawned; `PORT_OPENED` (1131–1214, 1240–1265) | none (writes through `link_table`) | `ports/link_table`, `hosts/window_hosts`, `hosts/service_host`, `daemon_process`, `windows/window_table` | 150 |
| 32 | `electron/main/channels/sender.ts` | sender | Electron checklist item 17: a window main created, its main frame, the app's origin (1113–1129); returns the window or null, and a null ends the handler | none | `windows/window_table`, `daemon_process` | 35 |
| 33 | `electron/main/channels/native_channels.ts` | native channel | every `ipcMain` channel, each behind the sender check, each argument checked | none | `channels/sender`, `ports/*`, `trace/trace`, `dialogs` | 90 |
| 34 | `electron/main/windows/window_table.ts` | window table | windows main created, focused or last focused, which have loaded (521–529, 538, 1096) | `windows`, `lastFocused`, `ready` | none | 50 |
| 35 | `electron/main/windows/create_window.ts` | window | a window's options (size floor, cascade, gate isolation, sandboxed preload) and the wiring of its events to the owners (1310–1365, 1458–1505) | none | `windows/*`, `hosts/host_supervisor`, `ports/*`, `deep_links`, `daemon_process`, `trace/trace` | 160 |
| 36 | `electron/main/windows/navigation_policy.ts` | navigation | what a window may open; outside links to the OS browser; `NAVIGATION_BLOCKED` by kind (1475–1500) | none | `daemon_process`, `trace/trace` | 45 |
| 37 | `electron/main/windows/renderer_recovery.ts` | renderer recovery | renderer gone or hung: which dialog, the 60 s rapid-crash guard, reopen or close (1366–1457) | `lastReopenAt`, `dialogShown`, per-window `unresponsiveAt` | `daemon_process`, `trace/trace`, `trace/vocabulary_spellings` | 130 |
| 38 | `electron/main/deep_links.ts` | deep link | the scheme, the second instance, the rewrite to `substrate://`, link kind, the queue until a window loads (708–720, 1508–1538) | `pendingDeepLinks` | `install_identity`, `windows/window_table`, `trace/trace` | 70 |
| 39 | `electron/main/dialogs.ts` | dialog | the native dialogs: open record, pick folder, startup failed, backend stopped; `NATIVE_DIALOG_CLOSED` | none | `trace/trace` | 90 |
| 40 | `electron/main/quit.ts` | quit | the cause, recorded once; holding quit for the daemon, then the hosts; the backend-died exit; the closing record last (1540–1690) | `noted`, `pendingCause`, `waitingForDaemon`, `hostsHeld` | `daemon_process`, `hosts/host_supervisor`, `dialogs`, `trace/trace` | 110 |
| 41 | `electron/main/menu.ts` | menu | the macOS menu bar and its key ownership | none (the `onSent` variable, menu.ts 24, becomes a parameter) | `menu_commands` | 170 |
| 42 | `electron/menu_commands.ts` | menu command | the closed list of words sent as `menu:<command>`; vocabulary shared by main, preload and the page, so it imports nothing (check 3, `menu-commands-is-a-leaf`) | none | nothing | 25 |
| 43 | `electron/preload.ts` | bridge | what the sandboxed page may reach: `window.native`, the listeners, the `host-port` hand-over | the two listener sets | `electron` at run time; `menu_commands` as a type | 100 |

**Module count: 40** (rows 14 and 23 merged into their owners; row 13 moved under `hosts/`). Row 34 is the table of open windows; row 35 builds one window and wires it. They are kept apart because rows 29, 31, 32 and 38 read the table, and row 35 imports the supervisor, which reads the table: one module would be a cycle. `invariants/` imports nothing from Electron or the rest of main, so tests
and harness gates load it in Node, as `invariants.spec.ts:18` and `connection_baselines.ts` do
today.

## 2. The mapping

| Path | Where its contents go | Action and reason |
|---|---|---|
| `substrate-ui/electron/build_commits.ts` | row 6, with `gitHead` and `buildCommits` (main.ts 213–235) | **Move** and merge: one module answers "which commits is this build". `web/app/__tests__/build_commits.spec.ts:13` loads it by path and follows it. |
| `substrate-ui/electron/invariants.ts` | rows 15–20: types and helpers 79–140 to 15; `see`/`tick` order to 16; waits 94–101, 158–167, 193–237 to 17; T4 169–184, 297–323 to 18; pane rules 274–390 to 19; server counts 148–152, 240–272 to 20 | **Rewrite** (M10; ruling 16: the rename updates `harness/library/product_imports.json` in the same commit): `see` (201–392) reads one shared pane state for five families, and line 198 records its complexity-103 suppression. Splitting by rule changes control flow (the `gone` filter at 212–219 before new waits; the server's `return out` at 256). |
| `substrate-ui/electron/main.ts` | rows 1–14, 21–40: trace 27–137 to 7, 8; checker wiring 138–211 to 8; commits 213–235 to 6; open and S2 237–301 to 8, 9; faults 303–331 to 11, 12; window records 333–358 to 8, 33; identity 360–403 to 3; daemon constants 405–423 and launch 506–676 to 21; PATH 425–471 to 4; log 473–504 to 5; readiness 678–706 to 22; page address (1122, 1128, 1402, 1484, 1501) to 21; deep links 534–539, 708–720, 1508–1538 to 38; hosts 722–931, 1046–1065 to 24–27, 29; held requests 790–838 to 28; service reports 941–1044 to 13; links 1067–1308 to 30–33; windows 521–529, 1310–1506 to 34–37; quit and backend death 1540–1690 to 40, 39; dialogs and close-window 1692–1727 to 39, 33 | **Move**, then the rewrites M1, M9, M11 and the defects EM-D1–EM-D6. Each section is one owner's data. `electron/main.ts` stays as the entry, row 1. |
| `substrate-ui/electron/menu.ts` | rows 41, 42 | **Move** to `electron/main/menu.ts`; the 13 words it sends (45, 75, 83, 95, 111, 112, 131, 137, 145, 147–149, 165) go to row 42. |
| `substrate-ui/electron/signals.gen.ts` | stays at `electron/signals.gen.ts` | **Stays.** Generated by `scripts/gen_signals.py` (`TS_OUTS`, line 27) from the locked vocabulary, the twin of `web/vm/signals.gen.ts` (controller plan, card 1). Every module under `electron/main/` but `invariants/` may import it (section 1), and `invariants/checked_record.ts` imports it for types. 1,141 lines: exempt from the size and width checks under the master's ruling on generated files. It changes only by regeneration, once, in controller card 2a's stage-8 bump (EM-D2). |
| `substrate-ui/electron/preload.ts` | row 43 | **Stays** as its own module: preload is the page's bridge, run in the renderer's sandbox with `require` limited to Electron's allowlist (preload.ts 9–13), not part of the main process, so it sits beside `electron/main/`, not in it. The 15 `ipcRenderer.on("menu:…")` lines (26–40) become one loop over the list (M14); two of them listen for words no menu item sends (EM-D5). |

Rows mapped: 5 of 5 part files, and `electron/signals.gen.ts`.

## 3. The checks that hold the target

Each runs from `substrate-ui/`.

1. **Nothing runs at import.** A top-level statement under `electron/main/` is an import, a
   declaration or an export, and a top-level `const`/`let` initialiser is a literal, a `new Map`/
   `new Set`, or a function or arrow, never a call. The static half is an ESLint rule, not a grep
   (a column-0 grep misses `const shellPathProbe = probeShellPath();` at main.ts 461 and
   `const singleInstanceLock = app.requestSingleInstanceLock();` at 1524):
   `no-restricted-syntax` on `Program > ExpressionStatement` and on
   `Program > VariableDeclaration > VariableDeclarator > :matches(CallExpression, AwaitExpression, NewExpression[callee.name!=/^(Map|Set)$/])`,
   scoped to `electron/main/**` less `electron/main/**/__tests__/**` (a spec's top-level `test(...)`
   is an expression statement); `electron/main.ts` is allowed its one `startApplication()` call.
   At run time `npx tsx harness/gates/electron_main/main_import_clean.ts`: it loads
   `dist-main/main/application.js` under a stub `electron` and asserts zero listeners on `app`,
   `process` (beyond Node's own) and `ipcMain`, no timer, and that the stub's `requestSingleInstanceLock`,
   `setName`, `setPath` and the stubbed `fs.readFileSync` and `child_process.execFileSync` were
   never called (M1).
2. **Size, width, names.** `python3 scripts/check_file_size.py electron` and
   `python3 scripts/check_names.py electron` (both made by test harness part 1 T22, stage 1, and
   reading `git ls-files`, not the working tree) report nothing under `electron/main/`,
   `electron/menu_commands.ts`, `electron/preload.ts`; `electron/signals.gen.ts` is skipped as a
   generated file under the master's ruling; `npx eslint electron/` passes with
   `complexity: 10` and `! grep -n '"electron/' eslint-suppressions.json`.
3. **Import edges** (`.dependency-cruiser.cjs`, `npm run cycles`):
   - `main-invariants-pure`: from `^electron/main/invariants/` to `^(electron/main/(?!invariants/)|node_modules/electron)`.
   - `main-trace-is-a-leaf`: from `^electron/main/trace/` to `^electron/main/(hosts|ports|windows|channels|quit|deep_links|dialogs|daemon_process|application)`.
   - `menu-commands-is-a-leaf`: from `^electron/menu_commands\.ts$` to anything.
   - `main-only-root-wires`: from `^electron/main/` (pathNot `application\.ts$`) to `^electron/main/application\.ts$`.
   - `preload-imports-electron-only`: from `^electron/preload\.ts$` to anything but `node_modules/electron` and `electron/menu_commands.ts` (type-only).
   - `main-no-host-internals`: from `^electron/main/` to `^electron/(window_host|service_host)/`; types come from `electron/link/host_protocol.ts` (hosts plan H-1).
   - `web-not-main`: from `^web/` to `^electron/main/`.
4. **One writer per table.** Each owned name is assigned in one file, and no owner exports a
   mutable table: a getter returns `ReadonlyMap`/`ReadonlySet`/`readonly` arrays, checked by
   `tsc` once the types say so. The grep below catches a second file that assigns by name; the
   types catch a caller that mutates what a getter returned, which the grep cannot see:
   ```sh
   for n in windowLinks windowHosts liveWindowHosts serviceHost unheard pendingDeepLinks lastReopenAt restartsAt windowsOpened serverLost serverExitCode; do
     c=$(grep -rlE "\b$n\b\s*(=[^=]|\+=|\.set\(|\.delete\(|\.add\(|\.clear\()" electron/main | wc -l)
     [ "$c" -le 1 ] || echo "two writers: $n"
   done | (! grep .)
   ```
5. **Menu words agree.** `npx tsx harness/gates/electron_main/menu_commands_agree.ts` fails unless
   the words `menu.ts` sends, the channels `preload.ts` hears and `electron/menu_commands.ts` are
   one set (after EM-D5: 13 words).
6. **Every native channel refuses a bad sender.** Equal counts prove calls, not refusals, so the
   grep is a floor: `test "$(grep -c 'ipcMain\.\(on\|handle\)(' electron/main/channels/native_channels.ts)" = "$(grep -cE 'const win = senderWindow\(event\);? *if \(!win\) return' electron/main/channels/native_channels.ts)"` and `! grep -rn 'fromWebContents(event.sender)\|as BrowserWindow' electron/main` (EM-D1).
   The proof is EM-D1's unit test: each channel, called with a sub-frame sender and a foreign window,
   writes no record, opens no dialog and closes no window.
7. **Coverage.** `python3 process/planning/2026-12-10-master-refactor/coverage/check_coverage.py` reports
   none of the five source paths unmapped or mapped twice.
8. **Behaviour held.** `npm run build`, `npm run test:unit` (holds `invariants.spec.ts` and
   `build_commits.spec.ts`), and the gates `invariant_signals.ts`, `trace_files.ts`,
   `main_signals.ts`, `fault_signals.ts`, `close_and_cancel.ts`, `window_host_isolation.ts`,
   `electron_deeplink.ts`, `electron_menu.ts`, `menu_commands.ts`, `electron_security.ts`,
   `renderer_crash_recovery.ts`, `quit_key.ts`, `new_window.ts`, `two_installs.ts`,
   `health_nav_characterization.ts`, and `tests/test_quit_clocks_519.py`. A move card passes them
   unchanged. `npm run test:unit`'s globs include `electron/main/**/__tests__/*.spec.ts`
   (window-editor plan, check 10), where `build_commits.spec.ts` and `invariants.spec.ts` move.

## 4. The cards, in order

Fields move before functions. A move changes no behaviour; its diff passes `git diff -M
--color-moved=zebra` and `scripts/check_code_unchanged.py`, and checks 2, 3, 7, 8 hold after it.
Rewrites and defects are their own cards and name what grades them. Defect cards are headed `D1` to `D6` and cited in prose as `EM-D1` to `EM-D6` (the card lists: `electron-main D<n>`), apart from test harness part 2d's `D` cards. Cards M1–M12, EM-D1, EM-D3 and
EM-D4 need no other layer (master plan stage 2): M9, M11, M12 and EM-D4 need only this layer's own
cards (EM-D4 needs M5 and M11), so the two security defects EM-D1 and EM-D4 both land in stage 2.
EM-D2 lands in stage 8 after controller card 2a, whose one vocabulary bump carries its value
(section 5, need 1). EM-D5 and M14 wait on window-editor M7, which moves the page's menu branches
from `web/reveal.ts` to `web/window/boot.ts`; M13, M15 and EM-D6 on the hosts stage (section 5,
item 3). M16 is struck: controller card 22 passed in sprint 182.

**Fields first**

- **M1. The composition root (rewrite of order only).** Add `electron/main/application.ts` with
  `startApplication()`; `electron/main.ts` calls it. Every top-level statement of section 0 moves
  into it in today's order, so the order inside equals the module order today. Add check 1's
  script. *Grades:* checks 1, 8; one source and one packaged launch write the same `main.jsonl`
  tag sequence through `APP_QUIT_COMPLETED`.
- **M2. Identity, PATH, log file, build commits.** Rows 3–6. *Grades:* check 8;
  `APP_BOOTED.app_commit`, `kernel_commit`, `app_name` equal before and after, source and packaged.
- **M3. The trace.** Fields first: the `trace` object (53–57) splits into `TraceFile` (row 7) and
  the trace's own fields (row 8); `serverTail` (150) to row 10. Then their functions. The writes at
  1312, 596, 642–643 and 664 become calls of `noteWindowOpened`, `noteServerLoss`,
  `noteServerExit`. *Grades:* `trace_files.ts` (the loss gate), S2 at the next boot, check 4.
- **M4. Faults and vocabulary spellings.** Rows 11, 12. *Grades:* `fault_signals.ts`.
- **M5. Daemon process and readiness.** Fields: `serverProc`, `serverPort`, `serverExited`,
  `serverStopRequested`, `serverSpawnedAt`, `stdoutBuf`, `serverLineBuf` (530–549) and `serverUp`
  (1540) become one record in row 21. Then rows 22, 23; the five `"http://127.0.0.1:" + serverPort`
  sites (1122, 1128, 1402, 1484, 1501) read row 21, the daemon process, which took row 23's page
  address when the two merged. *Grades:* T1 and T2 unbroken in a trace;
  `test_quit_clocks_519.py`; `health_nav_characterization.ts`.
- **M6. One host record, two tables.** `WindowHost` (731) and `ServiceHost` (896) are one shape
  written twice; they become `HostProcess` (row 24), held by rows 25, 26; row 27 takes 840–857.
  *Grades:* `window_host_isolation.ts`; `*_HOST_STARTED`/`*_HOST_STOPPED` pairs in a quit trace.
- **M7. Held requests.** Row 28. *Grades:* `close_and_cancel.ts`.
- **M8. The link table, then posting.** Row 30 (`windowLinks`, `linksOf`, the four closes,
  `closeHostLinks`, `windowsLinkedToService`), then row 31 (the four opens, `whenSpawned`).
  *Grades:* `window_host_isolation.ts`; `PORT_OPENED`/`PORT_CLOSED` pairs; check 4.

**Functions and rewrites**

- **M9. The supervisor (rewrite).** Row 29 takes the bodies of the two exit listeners (742–760,
  904–919) and `stopAllHosts` (1060–1065). `onBackendDied` repeats the second half of
  `stopAllHosts` by hand (1582–1584); it calls the supervisor's stop. *Grades:*
  `close_and_cancel.ts`; a backend-died trace keeps `WINDOW_HOST_STOPPED`, then
  `SERVICE_HOST_STOPPED`, then `APP_QUIT_COMPLETED`.
- **M10. The checker by rule (rewrite).** Fields first: `PaneState` (106–127) splits into the T4
  fields (row 18) and the rest (row 19); `waits` to row 17; the counters (149–152) to row 20. Then
  `see` becomes row 16's dispatch, calling each family in today's order with the early return kept;
  the suppression at line 198 goes. `connection_baselines.ts`, the two specs and the
  `electron/invariants.ts` entry of `harness/library/product_imports.json` (ruling 16) change in
  the same commit. *Grades:* `invariants.spec.ts` unchanged except its path and green;
  `invariant_signals.ts`; `connection_baselines.ts`'s per-record `see` cost not above today's.
- **M11. Windows.** Rows 34–37 and the two `native:` dialogs into row 39. `createWindow` (1311–1506,
  195 lines) splits into options and wiring (35), navigation (36) and recovery (37). *Grades:*
  `new_window.ts`, `renderer_crash_recovery.ts`, `health_nav_characterization.ts`,
  `NAVIGATION_BLOCKED` and `RENDERER_*` records unchanged.
- **M12. Deep links, quit, native channels.** Rows 38, 40, 33. *Grades:* `electron_deeplink.ts`, `quit_key.ts`,
  a quit trace ending in `APP_QUIT_COMPLETED`, `test_quit_clocks_519.py`.
- **M13. Service reports (stage 7, with the hosts plan).** Hosts is stage 7 and this layer's
  independent cards are stage 2, so "if the hosts card lands first" never holds. The card waits for
  the hosts stage: if the service host writes its own trace there, row 13 and EM-D6 are deleted in that
  card; if not, row 13 moves to `hosts/service_reports.ts` and EM-D6 follows. *Grades:*
  `workspace_files_signals.ts` and the file tags in a gate trace.
- **M14. Menu and preload share the words.** Rows 41–43. A sandboxed preload's `require` reaches
  only Electron's allowlist (preload.ts 9–13), so preload imports the list as a type and spells the
  words in one array; check 5 holds the three lists equal. Lands after EM-D5. *Grades:* check 5,
  `electron_menu.ts`, `menu_commands.ts`.
- **M15. The service host's page link goes (delete).** Hosts plan H-10 finds the service host's
  `window` message unused since sprint 712. Main posts it at 1175 as the page's `service` port,
  which preload passes on (73). When H-10 confirms no page code reads a `service` port, main stops
  posting it: `openServiceLink`, `closeServiceLink`, `ServiceLink` and the `service` half of
  `windowsLinkedToService` go. *Grades:* `new_window.ts`, `window_host_isolation.ts`; no
  `PORT_OPENED { host: service_host }` without `window_id` of a host link.
- ~~**M16. The page's assets off the daemon's origin (stage 9; only if controller card 22 fails).**~~ **Struck.** Controller card 22 passed in sprint 182: `four_windows_load.ts` holds 4 windows of 3 panes in both turn modes (`e8765afb`; the close of `process/sprints/2026-12-10-master-refactor/sprint-182-red-gates-and-four-windows.md`). No request needs serving off the daemon's origin, so no card is written.

- **M17. Every name under `electron/` is a full word (rename; stage 9, after M15 and hosts-workspace H-16; added 2026-12-13).** `names.json` allows 21 names under `electron/` (15 in `service_host/`, 3 in `window_host/`, 1 in `main/`, 2 in `electron/` itself). Each becomes a full word with its callers in the same commit; the entries leave `scripts/baselines/entries/electron-main-M17.json`. Gate: `check_names.py` names no file under `electron/`; the electron unit specs.

- **M18. A daemon that exits before it is up is reported with its own last line (stage 6, after daemon DM30; added 2026-12-13).** `spawnDaemon` (`electron/main/daemon_process.ts`) keeps the last 4,096 bytes of the daemon's stderr (line 160-163) and uses its last line only to name an `error_type` in the trace (170-181). When the daemon exits before it is up, `diedInUse` is false (line 172) and nothing else reacts: `waitForPortReadback` (`application.ts:314`, `daemon_readiness.ts:10-20`) keeps polling for `READBACK_TIMEOUT_MS` (5,000 ms) and rejects with `port readback timed out after 5000ms`, which `showStartupFailed` (`application.ts:321`, `dialogs.ts:45-52`) shows under "The backend server did not come up". The person reads a timeout, not that a daemon already answers on the store. The card rejects the readback at once when the daemon exits before it is up, with the last line of its stderr as the message. Spec: `electron/main/__tests__/daemon_start_failure.spec.ts` spawns a stand-in that prints a line and exits 3, and expects the failure to carry that line within a second. Gate: `new_window.ts`; `electron_security.ts`.
- **M19. `invariants.spec.ts` is under 500 lines (move; stage 6, first wave; added 2026-12-13, sprint 234).** `electron/main/__tests__/invariants.spec.ts` is 850 lines (`scripts/baselines/file_size.json`) and is Electron main's by master ruling 14; no card split it. It splits by invariant into `invariants_*.spec.ts`, each under 500 lines at 100 columns, the same specs passing. Gate that fails before: `check_file_size.py` lists the file; after, no file under `electron/main/__tests__/`. The entries go to `scripts/baselines/entries/electron-main-M19.json`.

**Defects, each its own card**

- **D1. Five IPC channels skip the sender check.** `native:signal` (345), `native:signals` (353),
  `native:close-window` (1694), `native:open-record` (1701) and `native:pick-folder` (1717) take
  `BrowserWindow.fromWebContents(event.sender)` and act; only `native:pane-link` (1301) runs
  `senderWindow` (1116). A sub-frame or a window main did not create can write trace records, close
  a window or open a dialog. `native:open-record` and `native:pick-folder` also pass a possibly
  null `win` to `showOpenDialog` as `BrowserWindow` (1703, 1719). Fix: every handler goes through
  row 32. *Grades:* a unit test of row 33 with a sub-frame sender and a foreign window; check 6;
  `electron_security.ts`.
- **D2. A hang's choice is recorded as a crash.** On `unresponsive`, Reopen and Close write
  `RENDERER_RECOVERY_OFFERED { reason: abnormal_exit, exit_code: 0 }` after the person chose
  (1436–1438, 1446–1448), and Keep Waiting writes no offer. The offer belongs before the dialog,
  with a hang reason; `electron/main/__tests__/renderer_recovery.spec.ts` asserts the offer precedes
  the dialog. Needs a `hung` value of `RendererRecoveryOfferedReason`, proposed and versioned
  in the vocabulary. The bump regenerates `web/vocabulary/signals.gen.ts`, `electron/signals.gen.ts`
  and `signals_gen.py`, so the value rides controller card 2a's one stage-8 bump (ruling 17), not a
  bump of its own: one version, one regeneration. EM-D2 lands in stage 8 after card 2a. *Grades:* the vocabulary diff;
  a gate trace of a forced hang.
- **D3. The checker reads `server.jsonl` synchronously before every record.** `checkRecord` (176)
  calls `readServerRecords`: `openSync`, `fstatSync`, `readSync`, `closeSync` (156–160) on main's
  thread for each main and window record, the cost sprint 532 took off writes (68–74). Fix: the
  follower reads on the 250 ms timer (before `tick`, so a T2 wait answered by a server
  `SERVER_STARTED`, invariants.ts 226, is read before its deadline is judged), at close, and before
  each window record that a rule compares against server counts: `SESSION_OPEN_ACKED` and
  `TURN_ACK` (S7, S8, 259–266) and `SESSION_OPEN_REFUSED` and `TURN_REFUSED` (S9, 74–75). This
  rewrite changes when the checker sees server records, so it first adds `invariants.spec.ts`
  cases that feed a window record before its server counterpart has been read, one per rule
  S7, S8, S9 and T2, and graded by them (master section 9, item 3). *Grades:* those cases;
  `invariants.spec.ts`; `connection_baselines.ts` timing; no new `INVARIANT_BROKEN` in
  `four_windows_load.ts`.
- **D4. A window opened while the backend-died dialog is up loads a dead port.** The draft said
  `activate` can load `127.0.0.1:null`; it cannot, because `activate` (1633) and the menu (1632)
  are installed only after the health check passed (1611, 1628). The real case: the daemon exits,
  `onBackendDied` awaits its dialog (1567–1575) with `serverUp` still true and `serverPort` still
  the dead port, and File ▸ New Window or the Dock creates a window (1311) that loads the dead page
  and forks a host. Fix: `daemon_process` clears `up` on exit; `create_window` refuses when it is
  false. *Grades:* a unit test of the refusal, `electron/main/__tests__/create_window.spec.ts`; check 8.
- **D5. Preload listens for two words no menu item sends.** `menu:open-record` (preload 26) and
  `menu:close-window` (32) have no sender: the menu sends `open` (menu.ts 75) and Close Window calls
  `win.close()` (101). Delete both listeners before M14, or check 5 fails on today's code. The page
  still reads both words: `web/reveal.ts:112-116` attaches a record from `payload.path` on
  `open-record` and has an empty `close-window` branch. `web/reveal.ts` is the window's boot
  (window-editor plan, row `web/reveal.ts`), so EM-D5 deletes both branches in `web/window/boot.ts`
  after window-editor M7 moves it there. *Grades:* check 5; `grep -rn '"open-record"\|"close-window"' web` finds nothing.
- **D6. Service reports are written for any window id.** The comment (941–943) says tags are
  written "for a window main created"; `noteServiceReport` checks only `typeof m.window ===
  "number"` (946). A report naming a closed or unknown window writes records into the trace with
  that `window_id`. Fix: write only for an id in `window_table` (row 13 sits under `hosts/` and
  may read it; under `trace/` it could not, check 3). Lands with M13.
  *Grades:* a unit test with an unknown id; `workspace_files_signals.ts`.

## 5. What this layer needs from others, and where the read contradicts the plans

**Needs.**

1. **Test harness and controller.** `electron/signals.gen.ts` keeps its path (section 2); EM-D2's
   vocabulary value rides controller card 2a's bump through `scripts/gen_signals.py`. Check 1's and check 5's scripts live in
   `harness/gates/electron_main/`; before H7 they run by `npx tsx` path. The 16 gates H7 files under
   `gates/electron_main/` are this layer's grades.
2. **Hosts and workspace.** One type module for the messages main and a host exchange (`release`,
   `held_unheard`, `held_at_stop`, `pane`, `window`, `service_link`, `host_link`, `trace`) in
   `electron/link/host_protocol.ts`; today main parses them by cast (`noteHostReport` 826,
   `noteServiceReport` 944). H-10's finding for M15.
3. **Hosts and workspace, order.** The comment at 941 names "stage 8", when the service host writes
   its own trace. If that lands first, row 13 and EM-D6 are deleted with it.
4. **Daemon.** The two stdout formats (`substrate-ui port=<n>` at 421, `substrate-ui trace_lost=<n>`
   at 422), `SUBSTRATE_PARENT_PID`, `SUBSTRATE_TRACE_DIR`, `SUBSTRATE_BOOT_ID` (614–618) and the
   quit clocks (daemon 40 s under main's 45 s, 420) stay a contract; the daemon plan says "no
   change" and keeps `test_quit_clocks_519.py`.
5. **Window and editor.** The window's menu dispatch reads the command type from
   `electron/menu_commands.ts`.

**Rulings that bind this layer.** Ruling 13 keeps main's link table keyed by pane (`main.ts:1104`);
ruling 14 gives `build_commits.spec.ts` and `invariants.spec.ts` to this layer; ruling 16 makes M10
update `harness/library/product_imports.json`; master section 7 now cites check 3. Items 1, 3 and 7
below are settled by those rulings and are kept as the record of why. No ruling is contradicted, and
nothing in the five source files places a Run, Input, Workspace, application, driver or text
measure in main. These contradict other text:

1. **Window-editor plan, rows at its lines 179 and 189**, maps `web/app/__tests__/build_commits.spec.ts`
   to `window/__tests__/window_state.spec.ts` ("App commit order; read by name only") and
   `invariants.spec.ts` into the same file. Both test this layer: `build_commits.spec.ts:13` loads
   `electron/build_commits.ts`, `invariants.spec.ts:18` loads `electron/invariants.ts`. They follow
   rows 6 and 16, to `electron/main/__tests__/`.
2. **Controller plan, section 5** ("Electron main. The window host's `stream` and `stream_path` ops
   become one `follow` op"). Main has no stream op; it posts ports and relays nothing (1067–1073).
   The ops live in `electron/window_host/main.ts`, the hosts plan's H-11.
3. **Window-editor plan, section 5**, says the window host's per-pane port "becomes per-Run once D2
   lands". The controller plan keeps `paneLink` per pane (its cards 19 and 20, `pane_registry.ts` row). Main's link table (1104) is keyed by pane;
   it stays per pane unless the two plans agree otherwise.
4. *Settled.* `harness/shakeout/trace_files.ts` goes to `harness/gates/electron_main/trace_files.ts` in test harness part 2f (`PLAN-2026-12-10-master-refactor-test-harness-part-2f.md:106`), as this item asked: the gate plants `SUBSTRATE_TRACE_CAP` (its line 29), which only main reads (main.ts 39).
5. **Hosts plan, H-10**, treats the service host's `window` link as having no consumer. Main posts
   that link as the page's `service` port (1175–1176) and preload hands it to the page (73). H-10
   must show no page code reads it before M15 lands.
6. *Struck, 2026-12-10.* The building-blocks plan file now opens with its own title and sections 0 and 1 (`PLAN-2026-12-10-master-refactor-building-blocks.md:1-3`); the item no longer holds.
7. *Settled.* Master section 7 now cites "Electron main plan, check 3" for main and preload
   (`PLAN-2026-12-10-master-refactor.md:117`). One clause there still differs from check 3: it says
   `preload.ts` "imports only that protocol" (`electron/link/host_protocol.ts`), while check 3's
   `preload-imports-electron-only` allows `electron` and `electron/menu_commands.ts` as a type and
   nothing else. Preload reads main's `host-port` meta and passes the port on (preload.ts
   68-74); it reads no message a host sends. The master's clause is asked to read as check 3 does,
   or check 3 adds `electron/link/host_protocol.ts` (type-only) if the link names move there.
8. **The draft's own errors**, corrected here: `app.on` ×7, not ×6; EM-D4's `null` port cannot occur;
   `id-length` follows the test-harness plan's ESLint rule, not the draft's `min: 3`.

**Seam rows (from the correctness review of 2026-12-11).** Electron main's specs live in `electron/main/__tests__/`: `electron/main/__tests__/build_commits.spec.ts` and `electron/main/__tests__/invariants.spec.ts` (master ruling 14).
