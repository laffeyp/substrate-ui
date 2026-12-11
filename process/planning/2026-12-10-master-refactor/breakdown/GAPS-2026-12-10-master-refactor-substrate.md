# Gaps in BREAKDOWN-2026-12-10-master-refactor-substrate.tsv

Each "?" in the index, with the plan text that leaves the field open, plus stage conflicts between the plans.

1. building blocks B9, needs: the gate rewrites of `session_prompt_once_across_restart.ts:94` (test harness card not named) and the 0.5 vocabulary ratification (no card). building-blocks plan, B9 and section 5 item 7; master §8 stage 3.
2. building blocks B17, needs and writes: the daemon and orchestration homes for `_daemon`, `builder`, `chat`, `daemon`, `session`, `interpreter`, `bundle`, `handoff`, `language` are not named by card or path. building-blocks plan B17 ("Order: the receiving plans have homes first"), section 5 items 2-3.
3. building blocks L2, needs: the orchestration card that creates `orchestration/language/` is not named. Stage conflict: the plan's stage line puts L2 in stage 4 "once orchestration's language/ home exists"; master §8 puts it in stage 5. Index uses 5.
4. building blocks E1, needs: the orchestration card that registers `session`, `daily` and the CI session and creates `orchestration/applications/`. building-blocks plan section 5 item 2.
5. building blocks E3, needs: "Order dependency on the substrate-tests plan", no card named.
6. building blocks B6 / agent library A1, stage conflict: building-blocks plan stage line lists B6 in stage 4 "with A1"; agent-library plan and master §8 put A1 and B6 in stage 3. Index uses 3.
7. building blocks B14a, stage: not in the plan's stage list. Assigned 3* (lands with B14).
8. agent library A5, needs and writes: "the orchestration card that creates the MCP channel module" is not named; the module path is not given.
9. agent library A8, needs: "examples/ and research/ exist" (section 5), no card named.
10. agent library A9, writes: the record_views module that takes `run_name` and `terminal_output` is not named ("substrate.record").
11. agent library A11, needs: "the public accessor the building blocks provide" has no building-blocks card.
12. agent library A12, writes: "three session tests" calling `_chat` are not named.
13. agent library A18 and A25, stage: split across stages 4 and 5; index records 4 for the stage-4 half.
14. agent library A24, needs: the orchestration card for `orchestration/tools/` is not named.
15. substrate tests 1-X6, needs: the public fault seam in `substrate.testing` (ruling 11) and orchestration's test-support seam have no card.
16. substrate tests 1-M6, needs: "the orchestration package exists and its first card moves session/" (card not named); plan cites master "card T19", which maps to no card (part 1 line 242).
17. substrate tests 2-D9, needs: "Candidate, Verdict exported from the best_of_n pattern" (section 4); no agent-library card names the patterns move.
18. substrate tests 2-R1, needs: "the agent-library card that moves the patterns to substrate/agents/patterns/"; no such card in the agent-library plan.
19. substrate tests 2-R2, needs: orchestration's public way to find committed records (section 4), no card named.
20. substrate tests 2-R6, needs: "the agent-library card that publishes them" (ToolStreamEvent, usage builder, request hook, named_to_positional, schema_for), not named.
21. substrate tests 2-M2, needs: "the orchestration package's first card moves session/", not named.
22. substrate tests 2-F2, writes: target given as `orchestration/support/registry_build.py` but card runs in stage 2 in place under `tests/session/`; the stage-2 path of the helper is not stated.
