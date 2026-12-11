# REVIEW — the daemon layer plan

*2026-12-10. Adversarial review of `PLAN-2026-12-10-master-refactor-daemon.md` against `PLAN-2026-12-10-master-refactor.md` and the code.*

## Verdict

**Not ready.** The defect cards hold up against the code: D1, D2, D3, D4, D12, D15, D16 and D19 each check out line by line. The plan's frame does not. Four of its six "contradictions" in section 5 are already settled by the master plan, and the plan keeps the stale positions in its target (the assay reader, the demo topologies). Its Stage A runs before master stage 6 without saying so. D20 needs a stage-7 product. Its card IDs D4 and D11 collide with cards in other plans and in the master plan's own text. About a third of its target modules hide no decision.

## What was checked

Checked against the code: 24 line claims. Read only: the master plan and the daemon plan, both in full. Excerpts read: `daemon/exchange.py`, `handler.py`, `app_state.py`, `process.py`, `drivers/login.py`, `drivers/resolver.py`, `drivers/routes.py`, `runs/records.py`, `runs/routes_records.py`, `runs/routes_topology.py`, `sessions/routes_{agent,catalog,edit,end,events,open,turn}.py`, `sessions/lifecycle.py`, `server.py`, and four tests. **Not read:** the two SYNTHESIS files, the other layer plans (only grepped for card IDs), `substrate/` beyond one grep, and the full text of any test file.

## Findings

1. **Section 5 argues with a master plan that has already moved.** CONFIRMED.
   - Plan §5.1 (daemon:304) says the master sets `daemon.http` "beside" `daemon.process`. Master:108 already layers them in this order: `server` → `daemon.http` → `daemon.process`.
   - Plan §5.2 (daemon:305) says the master gives the `RunFinalised` stop to B8. Master:151 and ruling 10 (master:87) already give it to D19.
   - Plan §5.3 (daemon:306) leaves the assay report open. Master ruling 5 (master:82) decides it: the research writes `report.json`, and the daemon reads it through `assay_format` and no longer calls `report_from_cells`.
   - Plan §5.5 (daemon:308) leaves `demo_topologies.py` open. Ruling 2 (master:79) makes it a substrate-ui test fixture.

   The master preamble (master:76) says each layer plan's **first card** amends its own text. No card does: D0 (daemon:261) only creates folders.

2. **The target ignores ruling 5.** CONFIRMED. Row `routes/assays.py` (daemon:38) imports "the assay reader (section 6)", a module that appears in no target table. D9.4 (daemon:277) moves `assay_cache` to it. That cache exists only because `report_from_cells` runs a bootstrap of about 8 s (`routes_records.py:62-80`). Under ruling 5 the bootstrap leaves, so the cache and its card go with it. What remains is a read of `assay_format`, with no row of its own.

3. **`demo_records.py` imports from the wrong layer.** CONFIRMED against master:79. The row (daemon:52) gives "May import: `orchestration` (demo topologies)". Ruling 2 makes `demo_topologies.py` a test fixture, so the import is `tests/fixtures`, not orchestration.

4. **Stage A conflicts with the master order and does not say so.** CONFIRMED.
   - The plan calls Stage A "no other layer needed" (daemon:259). The master puts all daemon work in stage 6 (master:140) and lists no D card in stage 2 (master:136).
   - D5 and D6 move files under `daemon/` before the master's stage-3 "D11 first" fixes the packaged smoke's freshness check, which misses `daemon/` (master:137). If Stage A runs early, those moves ship unchecked by the packaged smoke.

   Either the master lists D0–D8 in stage 2 after the freshness fix, or Stage A waits.

5. **Card IDs collide.** CONFIRMED by grep.
   - The master's "D11 first" (master:137) is the test harness's packaged-smoke card (`test-harness-part-2d.md:78`). The daemon's D11 is "one-shot runs leave the route" (daemon:288).
   - D4 names three different cards: the daemon's exit code (daemon:265), Electron main's dead port (`electron-main.md:238`) and a test-harness move (`part-2d.md:75`).
   - The master's defect row "window cards W5, D4" (master:157) is ambiguous between them.

   Section 10's wave script keys on card names, so it cannot tell these apart. IDs need a layer prefix.

6. **D20 needs something its stage does not have.** CONFIRMED against master:141. D20 (daemon:297) waits for the hosts-workspace parity fixtures, and the master schedules hosts-workspace in stage 7. Hosts-workspace in turn "needs … the daemon's routes". D20 belongs in stage 7. As written, stage 6 cannot close.

7. **D20 deletes the only test of ruling 6's save case.** CONFIRMED.
   - `test_workspace_write_387.py:184-214` is the only test of a save into an ended session (`off_record`, no record entry).
   - Row daemon:229 deletes the file with the file routes. §6 (daemon:337) cites those same lines as the behaviour O-18 changes.
   - D20's restate list (method refusals, Host/Origin, 413, Cache-Control) leaves it out. O-18's test-first rule (master:131, 154) then has nothing to rewrite on the Python side.

   The case must be restated against `POST …/file/written` before the delete.

8. **The route modules are cut by URL, not by noun or decision.** CONFIRMED against the rows.
   - Each of the 13 routes modules (daemon:24-38) writes no state. Its "decision" is a list of URLs.
   - `sessions.py` and `session.py` (daemon:24-25) serve one noun, the session, split by whether the path has an id.
   - `models.py` (20 lines), `bundles.py` (20), `assays.py` (30) and `model_channel.py` (35) are shallow by principle 3 (master:18: "a module with neither merges into its caller").

   The plan needs a stated reason that a URL resource counts as a hidden decision, or it should merge these modules by noun: session, records, workspace, drivers.

9. **`daemon/configuration.py` is placed by where it is read, not by what it is.** INFERRED. Its one key is `[session] turn_queue_cap` (daemon:19), the bound on turn admission. D13 gives turn admission to orchestration (daemon:290: "the queue admission and its `dequeue_turn`"). The setting belongs with that owner. The daemon only passes the file path.

10. **The import contract leaves the composition modules unconstrained.** CONFIRMED against daemon:240. The `layers` contract names `daemon.http`, `daemon.process` and `orchestration`. `daemon.application` and `daemon.configuration` sit in neither layer. `listeners` (http) imports `application` (daemon:23), and `application` imports `daemon.process.sign_in_terminals` (daemon:18). Nothing stops `application` from importing `daemon.http`.

11. **The quit's decision is listed twice.** CONFIRMED. Row daemon:41 gives `quit.py` "the first claim". Line 56 and D10 (daemon:284) move the claim to orchestration's `begin_stopping()`. Today the claim and the start of the 40 s hard-exit timer sit under one lock (`process.py:132-138`). D10 does not say whether the timer starts inside `begin_stopping` (an orchestration call starting a process timer) or after it returns (a window in which a second SIGTERM sees the claim taken and no timer running). INFERRED risk; the split is unspecified.

12. **Counts that are wrong.** CONFIRMED.
    - "today App holds 22 fields" (daemon:65): `app_state.py:24-70` declares 21. D9's eight items plus D10 cover 21.
    - "the same five trace helpers are written out in 17 test files" (daemon:54): `grep -lE '^def (_mark|_since|trace_mark|trace_records|traced_refusals)\('` finds 9, and 2 of those (`_file_routes.py`, `test_workspace_write_387.py`) are deleted by D20.
    - Row daemon:68 cites "today App, lines 111-113, 146-152", but `app_state.py` has 96 lines. The numbers must be `cli_versions.py`'s, and the row does not say so.

13. **Check 5 is narrower than the master contract.** CONFIRMED. The width check (daemon:249) scans `tests/support` only. Master:118 requires every file at 100 columns, so the moved `tests/daemon/*` and `tests/orchestration/*` go unchecked.

14. **Ruling 8 has no owner.** CONFIRMED. The master assigns "the command-line verbs (ruling 8)" to daemon stage 6 (master:140). The plan disowns them (daemon:307), and the master is not amended. `chat`, `session`, `builder` and the other verbs have no card in either document.

15. **D3 understates the folder defect.** CONFIRMED. `routes_agent.py:70-75` also calls `mkdir(parents=True)` on any absolute `workspace` query argument. D3's spec covers only `session=../..`. Whether an arbitrary absolute folder is intended for a local daemon is a ruling the card should state.

## Claims confirmed as written

The plan's line claims were right at these places:

- `exchange.py:180`, where `int()` runs outside the handler's `try`
- `handler.py:269-346`, the `do_*` methods
- `exchange.py:84-87` and `190`
- `drivers/routes.py:71`
- `routes_turn.py:247` (`session_mcp`) and `routes_catalog.py:85` (`workspace_add`)
- `login.py:130, 144`
- D12: `routes_topology.py:106-127` never registers the run, and `s_topo_` is a prunable prefix at `records.py:36-41`
- `routes_open.py:76` before `93-100`
- `routes_edit.py:100-110`, where the driver is written before the name is checked
- `routes_end.py` polls `read_record` every 0.05 s
- `routes_events.py:55-61` versus `132-140`
- `handler.py:191-193, 218-219`
- `resolver.py:166`
- `server.py:56, 60, 77-78`
- `process.py:133-135, 188`
- `lifecycle.py:98`
- `test_server_signals.py:39-40`
- `test_file_routes_read.py:231-232`
- `test_pty_routes_characterization.py:53-64`
