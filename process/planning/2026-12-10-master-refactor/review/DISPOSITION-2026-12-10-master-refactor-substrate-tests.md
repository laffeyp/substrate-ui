# DISPOSITION — review of substrate's tests, parts 1 and 2

*2026-12-10. One row per finding of `REVIEW-2026-12-10-master-refactor-substrate-tests.md`. P1, P2 are the two part plans; M the master plan; code paths are under `worktrees/modular-refactor/substrate/`.*

| # | Outcome | Evidence read | Reason |
|---|---|---|---|
| 1 | applied | M:78 (ruling 1); P1:18, 73, 128; P2:24, 158-162, 172, 190, 281 | `code_review` whole and `coding_flow` with gate and task are patterns. Their tests, the code-review join half, the coding-flow half of `test_on_failure_rest_456` and the coding-gate half of `test_interpreter_home_177` now go to `substrate/tests/agents/patterns/`; card 2-R1 lists them. |
| 2 | applied | M:79 (ruling 2); `tests/record/test_golden_master_18_360.py:35-56`; P1:156, 178; P2:154, 312 | `daily` is one of the five applications. Its scripted run goes to `…/applications/`; C2 removed. Golden master owners recounted: orchestration six (with `daily`), agent library two (`tool_loop`, `code_review`), research one, examples nine. |
| 3 | applied | M:79, 85, 88 (rulings 2, 8, 11); P1:113, 313, 336, 338; P2:155, 311-316 | Each contradiction was already settled. `score` row cites ruling 8; X6 follows ruling 11's public seams; C1, C2, C3, C5 replaced by one settled line; the unknown-topology test retargets to `--topology-module` in `command_line/`; `topology list` and `demo replay` cases are deleted with their verbs. |
| 4 | applied | `tests/_characterization_361.py:81`; P1:286; P2:103, 252, 254 | P2 now calls `pin_frames` and cites cards 1-P2 and 1-P3. |
| 5 | applied in part; for the master plan | M:136, 139; P1 §2 end, P2 §5 head | Both parts now prefix card IDs (`1-`, `2-`) so R1 and M1 no longer collide, and each lists its cards by stage. The master's T1–T19 come from the retired draft and name no card in either part; the stage table must cite `1-…`/`2-…` IDs. |
| 6 | applied | P1:23; P2:28, 72, 96, 97, 154, 155, 177, 247 | `cli/` → `command_line/`; `cli`, `ci`, `e2e` names replaced; P2 check 7's name grep now catches `cli`, `ci`, `e2e`. |
| 7 | applied | P2:12, 48, 67-74, 191-198; `pyproject.toml:107`; P1:205, 232 | Folder by harness duplicated the `realmodel` marker. The 13 files go to their subject folders with a `_real_model` suffix; `real_model/` removed from the target. |
| 8 | applied in part | P2:20, 31, 35; P1:33-36; `tests/support/_text.py` (24 lines) | `agents/testing.py` splits by noun into `testing/responders.py` and `testing/tool_arguments.py`. `support/text.py` merges into `session_build.py`. `support/__init__.py` leaves the module table (a package marker). `robustness_topologies.py` stays in `kernel/`: rejected as a move, but the reason is now written (only kernel files read it; `support/` holds cross-home data). |
| 9 | applied | P2:237; P1:261; `tests/session/test_handoff_control_334.py:22` | P2 check 3 now matches the bare `from test_… import` form. |
| 10 | applied in part | `src/substrate/agents` absent (ls); `src/substrate/testing.py` present; M:136-138 | F1 is placed in stage 4. P3 needs no stage-3 API: `substrate/testing.py` exists today, so it stays in stage 2 and the stage is now written. |
| 11 | applied | P1:312; `tests/kernel/test_append_at_rest_k340.py:122-131`; M:131, 137 | Verified: the new tests fail until B9. X5 now lands them `xfail(strict=True)`; the fix card removes the marker; the old pin is deleted in B9's commit. |
| 12 | applied in part | `ls src/substrate/session/*.py` = 31; grep of `session_build` over part-1 folders = 34 (7 outside `session/`, 27 in part 1's `session/` range) | D1 corrected to 31 modules. The 36 count does not reproduce; P1's 34 stands. |

Counts: applied 12 (four of them in part); rejected as stated: parts of 8 (`robustness_topologies` move), 10 (P3 stage), 12 (the 36 count); for the master plan: 1.

## For the master plan

- **Stage table cites draft card IDs.** M:136 ("substrate's tests T1, T2, T4–T6, T8, T11, T13, T14") and M:139 ("T19") name the retired draft's cards; neither part has T-IDs. The table should cite `1-P1`…`1-M6` and `2-F1`…`2-M2` per the stage lists now at the end of P1 §2 and the head of P2 §5. M:136's "part 1's T4" in the harness line is a different plan's ID and was not checked.
