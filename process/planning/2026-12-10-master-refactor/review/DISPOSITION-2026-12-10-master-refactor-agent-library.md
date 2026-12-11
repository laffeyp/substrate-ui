# DISPOSITION — review of the agent library plan

*2026-12-10. One row per finding of `REVIEW-2026-12-10-master-refactor-agent-library.md`. Paths under `substrate/src/substrate/` unless given in full.*

| # | Outcome | Evidence read | Reason |
|---|---|---|---|
| 1 | applied | `topologies/tool_loop/substrate_tools.py:356-361`; `language/token_count.py:27, 44`; master plan :80; building-blocks plan :224, :403 | Ruling 3 sends `token_count` to the agent library and B6 needs a destination. Added `agents/token_count.py` (noun: a prompt's token count; decision: the per-model factor); A9's injected `count_tokens` dropped; contradiction 1 struck. |
| 2 | applied | master plan :81 | Ruling 4 says the MCP server name leaves the stream module. Contradiction 3 struck. |
| 3 | applied | master plan :138-139; plan cards A5, A7/A17, A18, A24 | `substrate.agents` cannot hold orchestration names before orchestration exists. Order section now puts A5, A18's orchestration half, A24 and the final A25 deletion in stage 5; in stage 4 those names stay in the old packages, outside `substrate.agents`, and the suite takes the launch-variable set as an argument. |
| 4 | for the master plan | master plan :138; plan A22-A25 | Master stage 4 lists A1-A21 only. Plan's Order section now schedules A22, A23 in stage 4 and A5/A18/A24/A25 split across 4 and 5; the master table needs the same. |
| 5 | applied | `grep -rlE 'full_suite\|FULL_SUITE'`: 35 files outside `_deprecated/` and `build/`, including `session/config.py`, `session/registry.py`, `session/runs/build.py`, `session/runs/review.py`, `substrate-ui/daemon/sessions/build.py` | A7's caller list replaced with the full list; gates add the seven `tests/session/` files and two substrate-ui tests. |
| 6 | applied | `models/models.py:67, 77` | Both renames added to A18; check 6 now greps `Driver[A-Z]`, `ContextTokens`, `_extract_application_name`. |
| 7 | applied | `kernel/event.py:427-470`; `kernel/protocols.py:52` | No kernel Event kind carries `ModelUsage`. A1 states this and is sized by its importers; contradiction 2 struck. |
| 8 | rejected | `models/rate_limit.py:56, 59-80, 147-186` | Confirms A15; no change needed. `OllamaQuota` only supplies `ProviderQuota` classmethods; the default of 10 stands. |
| 9 | rejected | review's cited lines `tools/tools.py:412-416, 464`; `topologies/tool_loop/__init__.py:242-244` | Confirms A19-A22; no change needed. |
| 10 | rejected | `models/models.py:198-242` (only `_seed`, `_menu`), `:769-1060` (no `_model`; `:1054` the `getattr`) | Neither class sets `_model`, so the `getattr` already yields the class name and the rewrite keeps replay byte-identical. A13 now states the verification. |
| 11 | applied | `topologies/tool_loop/substrate_tools.py:409-425`; master plan :79 | Named for what it reads: `run_name` (and `terminal_output`). The `record.py` split is ordered before A9 in the needs section. |
| 12 | applied | plan section 1 rows for `tool_names.py`, `provider_errors.py`; master principle 3 (:22) | Neither module hides a decision of its own. Names merged into `tools/tool.py`; `ProviderStatusError` into `model_call.py`. `record_tools.py` gets a named split fallback. |
| 13 | rejected | building-blocks plan :127, :243-244 | The building-blocks plan maps `agents/patterns/`; the folder has an owner. Plan text now points there. |
