# Disposition — direction review 6, 2026-12-11

The reviewer read the kit's text files, the plan and its README in full with the Read tool, the five earlier dispositions in full with `cat`, the stage-4 rows of the breakdown by grep, and the closes of sprints 144 to 156 by extract. Each finding was checked against the code.

1. **R6 ran before substrate tests 1-M4; the research tests are not in `research/tests/`; A23 was folded into R6.** Accepted. Sprint 157 (1-M4) moves the research tests and runs R4's and R6's row gate, `pytest research/tests`. Departure recorded here: A23's move of the agency scorer to `research/assay/agency.py` landed inside R6 (sprint 152), before A21 (sprint 155), because the moved script imports it and C11 bars `substrate.topologies` from the research; A21 does not touch the scorer.
2. **Builders wrote new comments.** Accepted. The comment over `Tool.workspace` (`de08a40f`) and the one on the unbundled `session` and `daily` (`05333a82`) are deleted; `registry.py`'s tool allow-list comment drops "Sprint 217e" (substrate commit after `3874a04d`). The merge scripts now print every comment line a card adds, before the merge. A hook that fails any added comment line is rejected: a card that rewrites a stale comment so it states what the code does adds lines too.
3. **A test placed in its own file to hold a count.** Accepted. Sprint 158 (1-M3) places `test_tool_loop_wrap_up.py`'s test by its subject and splits any file that then exceeds its baseline by subject.
4. **Interim states missing from disposition 5's list.** Accepted; added there.
5. **`make_regression_planner`, `regression_held` and `regression_passed` kept with only tests and `_deprecated/` as users.** Accepted. They go with the card that deletes `_deprecated/` (ruling 23 and plan section 5); recorded in disposition 5's list.
6. **Closes give counts where file lists were asked for.** Accepted. From sprint 157 on, each card's close lists every test file run by path; the card text says so.
7. **Record-keeping.** Accepted. Sprint 145's card reads `substrate tests 2-R1`; sprint 122, merged in stage 3 as `1bb84343`, is closed.

What of stage 4 remains: 1-M3 and 1-M4 (running), 2-F1 (the `agents/testing/` package, after 1-M3), A18's stage-4 half (the model-facing text naming "this session"), and T27.4 with the full suite and every gate once. A25's `tool_loop` half cannot finish in stage 4: `topologies/tool_loop/substrate_tools.py` holds the program's six tools, which ruling 19 sends to orchestration in stage 5; A25 is a stage-5 card.

Confirmed after this disposition was written: substrate tests 2-D9 is done. No test imports `Candidate` or `Verdict` through `coding_flow`; E5 (sprint 143) stopped `coding_flow` re-exporting them and repointed the tests. Substrate tests 1-M2 is done: the ten text-measure test files are in `tests/language/`, and no test outside it imports `substrate.language`.
