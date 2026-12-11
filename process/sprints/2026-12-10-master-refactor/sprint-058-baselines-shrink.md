---
id: 58
card: baselines back to their counts (found at sprint 57)
status: closed
pass_kind: functional
---

# Sprint 58 — Every baseline that grew in stage 2 shrinks back

## scope

Baselines only shrink. Since the end of stage 1 (`73f4b198`), five files' counts grew, and the cards raised the baselines to match. Fix the code so each count is at or below its stage-1 value, and set each baseline back to that value or lower:

| File | Baseline | Stage 1 | Now |
|---|---|---|---|
| `substrate-ui/web/app/App.tsx` | `scripts/baselines/file_size.json` (lines at 100 columns) | 1,688 | 1,690 |
| `substrate-ui/harness/shakeout/signin_load.ts` | `file_size.json` | 743 | 744 |
| `web/app/__tests__/language_lens_switch.spec.ts` | `eslint-suppressions.json`, `max-len` | 16 | 17 |
| `web/controller/record_view/turn_rows.ts` (was `web/vm/rows/turn_rows.ts` or its stage-1 path) | `eslint-suppressions.json`, `max-len` | 22 | 24 |
| `substrate/tests/topologies/tool_loop/test_tool_args_skill_and_runs_435.py` | private imports | 1 | 4 |
| `substrate/tests/session/test_prompt_fragment_role.py` | private imports | 0 | 1 |

The growth came from longer import paths (wrapped lines count twice) and from tests reading private names. Shorten the long lines (for example, by importing through a module's index or by splitting an import over lines only where that does not grow the size count). The two substrate tests reach the same values through public names: each schema through the public tool it belongs to, the prompts folder through a public function of `substrate.session.roles`, adding a public name only where the module already exposes that value to its callers. Then delete `substrate-ui/scripts/baselines/entries/substrate-tests-1-R4-2-R3.json`, which excused the private imports. No assertion changes; no test is added or lost.

## where to work

Work in a pair of worktrees, because the checks read both repositories:

- `mkdir -p "/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-baselines"`
- from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-baselines/substrate-ui -b card/baselines modular-refactor`
- from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-baselines/substrate -b card/baselines modular-refactor`

Run `npm ci` in the substrate-ui one and `uv sync --extra dev` in the substrate one. Commit on `card/baselines` in each repository and push both. Do not merge. Do not remove the worktrees. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution. No file may hold a path from the machine's temp or scratch folders.

## the tests to run

`uv run pytest tests/topologies/tool_loop/test_tool_args_skill_and_runs_435.py tests/session/test_prompt_fragment_role.py -q` in substrate (same count before and after); the specs `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists in substrate-ui. Nothing else.

## the rules

- Write no comments.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

From the substrate-ui worktree, `check_file_size.py`, `check_names.py`, `check_private_imports.py`, `npm run lint`, `npm run build`, `npm run cycles` exit 0; each count in the table is at or below its stage-1 value, and so is its baseline; the entry file is gone.

## signal report

In your final message: each commit's hash in each repository, each count before and after, and each command's exit code.

## close

Closed 2026-12-11. substrate-ui `5d4cfeb3`, substrate `09b084a6`: every count in the table is back at or below stage 1 (App.tsx 1,687; signin_load 743; the spec 16; turn_rows 22; private imports 1 and 0); the excusing entry file is deleted; `shipped_prompts_dir` is public in `substrate.session.roles`. All checks pass on the merged tree; 107 substrate tests pass before and after.
