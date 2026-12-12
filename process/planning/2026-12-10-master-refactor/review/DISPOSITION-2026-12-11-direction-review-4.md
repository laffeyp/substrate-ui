# Disposition — direction review 4, 2026-12-11

The reviewer read the plan, its README and dispositions 1 to 3 in full, and the git logs, the closes of sprints 124 to 135 and the BLACKBOARD tail; it did not read the kit or the earlier layer reviews (about 800 KB). Each finding was checked against the code before this disposition.

1. **Second homes.** Accepted. Sprint 134 merged after the review was written: `substrate/models/__init__.py` holds only `DriverFamily` and `DriverParamKey`. The `positive_int` re-export in `substrate/tools/__init__.py` (sprint 131) is gone; its one test importer takes it from `agents/tools/tool.py`. `models/harness_streams.py` stays until A5, as sprint 125 records.
2. **`research/assay/coding.py` imports `cli.interpreter`.** Accepted. The B17 row now names this importer and the fix: the research takes the environment as a parameter, as `run_swebench_one` does after sprint 129.
3. **`registry.py` baseline 2219 to 2226.** Rejected. The Architect allowed a rise on a file with a clear plan to split it; orchestration row 215 is that plan.
4. **The E501 per-file-ignores list has no shrink check.** Accepted. Sprint 136 adds the check now rather than at stage end.
5. **New comments.** Accepted in part. The boundary fixture's comments no longer restate the counts its test pins. Merges now diff added comment lines. Comments already merged (sprint 118's `RunTerminator` fields, sprint 135's report path, the research's "sprint 151 review fold") are read by the cards that next touch those files.
6. **Decisions only in card closes.** Accepted. This file records stage 4's departures from the breakdown so far: sprint 135 brings ruling 5's assay half (daemon DM9.4) into stage 4 so R1 could merge; sprint 128 adds `catalog/measure.py`, a fifth catalog module holding the shared types; sprint 127 splits E4, its `r1_ensemble` half waiting for E1; sprint 134 is new, removing the re-exports sprint 125 left; baseline entries are folded after each merge instead of by T27's integrator card.
7. **Stage 3 had no full-suite run.** Rejected. The Architect ruled that stage 3's full run waits until stage 4 ends ("no after next stage go go go").
8. **Test scope.** Noted. Closes cite the test files run. Sprint 135's close names `tests/assay/test_assay_cells.py` and `tests/test_assay_report_route.py`.
9. **Docstrings naming the program (A13, A17, A18) and C11 hits until E5.** Recorded in the closes; E5 stays ahead of any card that relies on C11.
