# DISPOSITION — cross-layer review of the master refactor

*Each finding of `REVIEW-2026-12-10-master-refactor-cross-layer.md`, checked against the code or the plans before it was applied to the master plan. These findings were applied to the master plan only. The layer plans they touch were reconciled afterwards, through the seam check (`coverage/check_seams.py`) and the `DISPOSITION-…-seam-*` files.*

| # | Outcome | Evidence read | What changed |
|---|---|---|---|
| 1 | applied | building-blocks plan, cards L2 and E1: both write into orchestration folders | L2 and E1 moved to stage 5, where those folders are created |
| 2 | applied | daemon plan §5.4; building-blocks plan B17 | B17 placed in stage 6 and named as the owner of the CLI verbs; O-16 after B17 and the harness callers |
| 3 | applied | `substrate/src/substrate/cli/score.py:13-14` imports the conversation instruments | ruling 8 sends `score` to the examples |
| 4 | applied | orchestration plan :428-429 imports `count_tokens` from `substrate.language` | ruling 3 names the agent library as `count_tokens`' home for both plans |
| 5 | applied | agent-library plan :95; orchestration plan :413-414 | ruling 19: the toolkit splits by what each tool reads |
| 6 | applied | controller plan :500-505 | the contract names `Input` as the writer of per-Input state |
| 7 | applied | controller plan :509-513; `slash.ts:200-201` | the TypeScript layer order adds `instrumentation` and `display settings` below the controller |
| 8 | applied | controller plan, cards 9, 15, 16, 18, 19, 21 | the stage and defect tables use the controller plan's card numbers |
| 9 | applied | `server.py:54, 66` binds port 0; `package.json:10, 41` runs `uv run --project ../substrate` | section 10: paired worktrees per card across the two repositories; port 0 struck as new work |
| 10 | applied | import-linter's contract types constrain modules, not imported names (from its documentation as known, not re-read here) | the private-name rule becomes an AST check, `check_private_imports.py` |
| 11 | applied | `substrate/__init__.py:20-21`, `language/lexicon.py:18`, `language/measures.py:20` use `importlib` without loading by name | the string-load grep targets `import_module`, `__import__`, `spec_from_file_location` |
| 12 | applied | `cli/session.py:11`, `cli/chat.py:24` import `cli._daemon` | the "no `daemon` name" contract starts from a baseline that empties at B17 |
| 13 | applied | `daemon/runs/applications.py:108-109`; `four_windows_load.ts:54-55` | the pair-coding comment defect and the stall get rows; the stall was later re-assigned to controller card 22 as a check, after `reveal.ts:44-45` and `daemon.ts:10-18` showed the renderer opens no socket of its own |
| 14 | applied | ruling 17; test harness 2b :157 | the vocabulary card is placed in stage 8 |
