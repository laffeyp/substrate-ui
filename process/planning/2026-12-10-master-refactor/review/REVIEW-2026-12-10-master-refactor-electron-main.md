# REVIEW — Electron main layer plan

*2026-12-10. Adversarial review of `PLAN-2026-12-10-master-refactor-electron-main.md` against `electron/` and the master plan.*

## Verdict

The line evidence holds up. Of 34 cited lines checked, 34 say what the plan says. The structure is weaker. The plan was written against a 154-line master plan that has since grown to 189 lines and 18 rulings, and its section 5 still says "none of the eight rulings names Electron main". One import rule contradicts one defect fix. Two defect cards fail their own grades on today's code. Check 1's grep misses statements the plan names. Six target modules have neither a hidden decision nor owned state, which principle 3 says should merge into their caller. The plan can go ahead once it is amended; it is not ready as written.

## Findings

**1. Section 5 contradicts master section 6 and is stale against it.** CONFIRMED.
Plan claim (electron-main:276-277): "No ruling of master plan section 6 is contradicted: none of the eight rulings names Electron main." Evidence: master:89-96 holds rulings 1-18. Ruling 13 (master:90) names "Main's link table stays keyed by pane (`main.ts:1104`)". Ruling 14 (master:91) assigns `build_commits.spec.ts` and `invariants.spec.ts` to Electron main. Master:114 now cites this plan's check 3. So contradictions 1, 3 and 7 (electron-main:280-291, 300-302) are already settled by the master plan, and the plan presents them as open. The read line (electron-main:10, "master plan (154)") records the old file. Ruling 16 (master:93) also binds this layer and goes unmentioned: rows 15-20 rename `electron/invariants.ts`, which `connection_baselines.ts` imports, so M10 must update `harness/library/product_imports.json` in the same commit. M10 (electron-main:190-195) does not say so.

**2. Check 3's trace-leaf rule forbids D6's fix.** CONFIRMED (plan text).
Row 13 `trace/service_reports.ts` may import only `trace/trace` (electron-main:57). D6 (electron-main:252) makes it "write only for an id in `window_table` or in `link_table`'s host links". Check 3's `main-trace-is-a-leaf` (electron-main:123) forbids `electron/main/trace/` from importing `windows/` or `ports/`. Either the check fails or the fix needs an injected predicate that no row names. The deeper problem is placement. A service host report is the service host's message, decoded and validated; its noun is the host link, not the trace. It belongs under `hosts/`. Under `trace/` it is placed by the job it does (writing records).

**3. D5 fails its own grade: the page still reads both words.** CONFIRMED.
Plan claim (electron-main:245-248): delete the preload listeners for `open-record` and `close-window`; graded by "`grep -rn '"open-record"\|"close-window"' web` finds no reader left needing them". Evidence: `web/reveal.ts:112-116` has `command === "open-record"` (it attaches a record from `payload.path`) and `command === "close-window"`. The grep finds both. D5 also has to delete those branches, and that file belongs to the controller or window layer, so D5 is not "needs no other layer" (electron-main:153-154).

**4. Check 1's grep misses the import-time work it is meant to catch.** CONFIRMED.
The regex (electron-main:112) anchors `probe` and `spawn` at column 0. Today's calls are `const shellPathProbe = probeShellPath();` (main.ts:461) and `const singleInstanceLock = app.requestSingleInstanceLock();` (main.ts:1524). Neither matches. The only `const` form it catches is `const [A-Z_]+ = JSON.parse` (main.ts:365). The runtime gate (electron-main:114-116) counts listeners and timers, so it misses a top-level `execFileSync`, `readFileSync`, or lock request. Check 1 as written does not prove "nothing runs at import".

**5. Six modules are shallow: no hidden decision and no owned state.** CONFIRMED (plan rows).
Principle 3 (master:18) says a module with neither merges into its caller.
- Row 1, `electron/main.ts`: decision "none", state "none" (electron-main:45). Its reason is that `package.json:7` loads it, which is where the file sits today. `package.json` could point at `application.js` instead.
- Row 12, `vocabulary_enums` (25 lines): two mapping helpers and no state. Its only callers are rows 11, 28 and 37.
- Row 14, `window_records` (40 lines): "stamping … and passing each to the trace" is the trace's own decision (row 8 owns the record context, `windowSeq`).
- Row 15, `checked_record`: a type and helper bag (`tagOf`, `paneOf`, `isWindow`). It is cut by "shared types", which is a job.
- Row 23, `page_address` (40 lines): it reads `daemon_process`'s port. The app's origin is the daemon's address, so it belongs with row 21.
- Row 42, `menu_commands` (25 lines): a closed list. It is defensible as vocabulary, but it sits at `electron/` with no layer rule.

Rows 34 and 35 both give the noun "window". Two modules with one noun means one of them is cut by job: options and wiring versus the table.

**6. Names are not all full words.** CONFIRMED (plan text); the checker's verdict is INFERRED.
`ipc/`, `ipc_handlers.ts` and `sender_check` (rows 32-33), plus `vocabulary_enums` (row 12), carry the abbreviations IPC and enum. Master:12 and master:21 require full words. `scripts/check_names.py` does not exist yet (ls: no such file), so the plan cannot claim check 2 passes. `ipc_handlers` is also the name of a job; the noun is the channel (row 33's own Noun column says "IPC channel").

**7. The mapping row for preload argues from where the file sits.** CONFIRMED.
"**Stays** (create_window loads it by path, main.ts 1339)" (electron-main:101). Principle 2 (master:17) rejects this reason. The valid reason is that preload is the page's bridge, a separate process with its own sandbox (preload.ts:9-13). The placement may still be right, but the row has to give that reason.

**8. The line estimates understate the 100-column rewrap.** CONFIRMED.
The plan says its estimates are "today's lines … rewrapped at 100" (electron-main:39-40). Today 284 of main.ts's 1,727 lines run past 100 columns, and a mechanical rewrap gives 2,023 lines. `createWindow` (1311-1506) rewraps to 217 lines, against the 160 + 45 + 130 the plan budgets for rows 35-37 (not by itself a breach). Pane rules 274-390 rewrap to 135 under a mechanical split, against 170 in the plan; that one is fine. No row looks likely to reach 500. The figures are guesses, though, not rewraps.

**9. D2 is not independent.** INFERRED.
D2 needs a new `hung` value of `RendererRecoveryOfferedReason` and a vocabulary version bump (electron-main:229-230). Ruling 17 (master:94) puts vocabulary renames in the controller stage, and `signals.gen` is shared by web and harness. Even so, electron-main:153-154 lists D2 as a stage-2 card that "needs no other layer". A version bump reaches every consumer of the vocabulary.

**10. D3's fix moves checker ordering without a spec.** INFERRED.
`checkRecord` (main.ts:176) drains `server.jsonl` before every `see`. S7 and S8 compare window counts against server counts (invariants.ts:250-260, the server `return out`). The fix reads server records only on the 250 ms timer and before two window tags. Any other rule that depends on the order of server and window records, such as T1-T3 ending a wait on the server's exit, would see server records late. Master:168 requires a rewrite to name the specs that drive it, and D3 names no S/T rule test for interleaving.

**11. M13 and section 5 item 3 cannot both hold.** CONFIRMED (plan text).
M13 is a stage-2 card (electron-main:153). Section 5 item 3 (electron-main:267-268) says row 13 is deleted if the hosts plan's service-host trace "lands first". Hosts is stage 7 (master:141), so stage 2 always comes first. M13 moves 140 lines that the plan expects to delete later. The deletion should be the card, and M13 should wait.

**12. Check 4 cannot see writes through methods, and `pending` is a common word.** INFERRED.
The grep (electron-main:130-133) counts files with `name =`, `.set(`, `.add(` and similar. Once M3 moves writes behind `noteServerLoss` and the other note calls, every write sits in one file by construction, so the check proves nothing about callers mutating returned maps. `pending` (row 38) will match unrelated locals in any file.

**13. Check 6 counts calls, not refusals.** CONFIRMED (plan text).
Equal counts of `ipcMain.on|handle(` and `senderWindow(event)` (electron-main:138) pass a handler that calls `senderWindow` and ignores a null result. Today's handlers already act on a null `win` (main.ts:347, 1703 `win as BrowserWindow`, 1719).

## Claims checked and found correct

The registration lines in section 0: `process.on` at main.ts:312 and 315; `app.on` at 325, 396, 1517, 1528, 1644, 1677 and 1690 (seven, as the plan says); `ipcMain` at 345, 353, 1301, 1694, 1701 and 1717; `setInterval` at 177; 365, 372, 398-401, 461, 1516, 1524 and 1592. Also: `activate` at 1633 inside `whenReady`; the trace writes at 596, 642-643, 664 and 1312; `WindowHost` (731) and `ServiceHost` (896) have the same shape; `onBackendDied` repeats the stop sequence at 1582-1584. D1 holds: five handlers use `fromWebContents` without `senderWindow`, at 345-358 and 1692-1727. So does D2 (ABNORMAL_EXIT with exit_code 0 after the choice, 1436-1448), and D3 (the synchronous open/fstat/read/close, 153-176). The menu sends 13 words (menu.ts:45-165) and preload listens for 15 (preload.ts:26-40); `onSent` is at menu.ts:24. `invariants.ts:77` imports only `./signals.gen`. The complexity suppression is at invariants.ts:197-199. The stdout formats are at main.ts:421-422, the 45 s grace at 420, `TRACE_CAP` at 39, `serverTail` at 150, the `service` port post at 1175, and preload's port hand-over at 73.

## Not read

`electron/main.ts` was read only at the cited ranges. This review did not read the two SYNTHESIS files or the other layer plans, so it did not check contradictions 2, 4, 5 and 6 (controller, test harness, hosts H-10, building-blocks file). It ran none of the checks or gates. It did not confirm whether any page code reads the `service` port (M15), whether `connection_baselines.ts` imports by path, or whether H7 files 16 gates.
