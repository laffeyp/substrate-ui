# Disposition — direction review 5, 2026-12-11

The reviewer read the kit's text files, the plan and its README in full with the Read tool, the four earlier dispositions in full with `cat`, and the closes of sprints 136 to 143 by extract. Each finding was checked against the code before this disposition.

1. **`tool_loop_topology` twice; `full_suite` and the program's tool names in `substrate/tools/tools.py`.** Accepted. Sprint 144 (A8) removes the wrapper and the demo policies; A7 follows it and deletes `full_suite` and `FULL_SUITE`. The program's tool names leave `substrate/tools/` with orchestration's tools (ruling 19) in stage 5. Interim states that ruling 24 forbids are recorded here, each with the card that ends it.
2. **The delegate live-model test failing across sprints 140 and 141.** Accepted. Sprint 146 diagnoses it from the code and fixes it; it runs after sprint 144, which touches the same loop.
3. **Pattern tests behind their code.** Accepted. Sprint 145 (substrate tests 2-R1) moves them now. From here a move card carries its tests in the same commit, as plan section 9 item 2 says.
4. **`test_record_read_model_457` lowered after a merge.** Accepted as a lesson: a card that moves a committed record runs the tests that count committed records (`test_record_read_model_457`, `test_golden_master_18_360`, `test_topology_pressure`). The edit itself was right and is in substrate `85d9a019`.
5. **Sprint 143's close cites no `smallest_test_set.ts` run.** Accepted. The builder ran `npx tsx scripts/smallest_test_set.ts --base 74692cde --run` (exit 0, nothing picked); the close now says so.
6. **A history comment carried by sprint 139's split.** Accepted. `research/assay/arm_measures.py` states its rule without "Sprint 158 review F2". Merges read the comment lines of split files, not only added lines.
7. **Interim states recorded only in closes.** Accepted. Open interim states, each with the card that ends it:
   - `ProviderStatusError` beside the text-matched retry branch in `agents/rate_limit.py` (sprint 137): ended by A15.
   - The demo policies in `model_step` and the second `tool_loop_topology` (sprint 142): ended by A8, sprint 144.
   - `full_suite` and `FULL_SUITE` in `substrate/tools/tools.py` (sprint 141): ended by A7.
   - The pattern tests under `tests/topologies/` (sprint 143): ended by 2-R1, sprint 145.
   - `models/harness_streams.py` holding the MCP names (sprint 125): ended by A5, stage 5.
   - `tests/agents/patterns/test_code_review_declared.py` importing the private `substrate.topologies._code_review` (sprint 145): ended by R2.
   - `session/topology.py:537` wrapping up with the last tool output while `agents/tool_loop/model_step.py` calls the model (sprint 154): ended when the session topology moves to orchestration in stage 5 and takes the library's wrap-up.
   - `SUBSTRATE_LAUNCH_VARS` public in `substrate.tools` (sprint 147): ended when the program's tools leave for orchestration in stage 5.
   - `session` and `daily` out of the bundled registry (sprint 144): ended by orchestration's applications in stage 5 (ruling 2).
   - The calculator's committed record with no generator (sprint 144): ended by E1, which rewrites `gen_topology_records.py`.
   - E4's `r1_ensemble` half (sprint 127): ended by E1.
   - `substrate_boundary.py` gaining exports (`ReportFile`, `write_report`, `file_and_shell_suite`, sprints 147 and 135): ended by O-16, which deletes the file.
   - `make_regression_planner`, `regression_held` and `regression_passed`, used only by tests and `_deprecated/` (sprint 149): ended by the card that deletes `_deprecated/`.
