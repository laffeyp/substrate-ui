# DISPOSITION — the two reviews of 2026-12-12

## `REVIEW-2026-12-12-work-through-stage-4.md`

All nine findings were checked against the code and hold.

1. **Half of stage 2 was skipped.** Applied in part. The seven live defects are fixed (substrate-ui `9f3fbfee`), and substrate tests 1-X2 and 2-R7 are done. The other 57 cards are in `breakdown/OPEN-2026-12-12-master-refactor.txt`, and the builder fails from stage 6 on while one is there.
2. **Ollama 429 and 503.** Applied another way. `RateLimitedResponder` has none of the tool-calling or streaming methods sessions use, so the Ollama connection waits instead, unless the responder sits inside the limiter (`wait_when_busy=False`, the research). Up to three tries; a `Retry-After` over 60 s fails at once. It does not cap concurrent calls.
3. **The unverified mark at the step budget.** Applied.
4. **`inspect_record` paging.** Applied: the cursor carries the page size, a call with a cursor reads events, and `record` is not required.
5. **The formatting commit.** Applied (substrate-ui `089a05ee`), with the commit hook formatting Python and TypeScript. The file-size baseline was measured again (18 files over 500 lines, now 45) and the client line-coverage floor went from 42 to 41; function and branch coverage did not move.
6. **Baseline entries for deleted files.** Applied; the three checks fail on one.
7. **Stage 3's two test cards.** Applied.
8. **Comments naming modules that do not exist.** Applied.
9. **The read cap counts characters.** Applied; it counts the bytes the line takes on the record.

## `REVIEW-2026-12-12-master-refactor-correctness.md`

Copied from the main checkout, where it replaced the text of `REVIEW-2026-12-10-master-refactor-correctness.md`.

1. **The `?` fault.** Holds: `build_breakdown.py` dropped `?` from the order and never failed on one. Applied: the builder fails on a `?` up to the active stage; the README and the master plan say who settles one and when; the seven in stages 1 to 4 are settled. Stage 5 has 12, and stage 5 cannot start until they are settled.
2. **"Stage 2: closed."** Rejected. The review matched some merges and spot-checked others; 57 cards are not built (above). `web/surface`, `web/views`, `web/editor` and `web/window` do not exist.
3. **The two red-gate cards are missing from `knownFailing`.** Settled: `graph_model_lane_on_resume` and `session_prompt_once_across_restart` both passed in the full run of 2026-12-12, so an empty list is right.
4. **No sprint file carries a plan card id.** Rejected. All 171 files in `process/sprints/2026-12-10-master-refactor/` have a `card:` line. The review searched `process/sprints/` without that folder.
5. **`editor_save.ts` asserts `off_record`; `substrate_boundary.py` still exists.** True, and both wait for stage 5 or later, as the review says.
6. **"48 cards not landed."** The review's own stage counts (51, 33, 23, 21, 20, 13) sum to 161.
