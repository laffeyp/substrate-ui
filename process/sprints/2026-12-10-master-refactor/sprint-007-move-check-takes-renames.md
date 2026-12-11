---
id: 7
card: test harness 2f F2
status: closed
pass_kind: tooling
---

# Sprint 7 — the move check takes renames

## scope

`scripts/check_code_unchanged.py` proves that a commit changed only comments: for every changed `.py`, `.ts` and `.tsx` file it compares the code with comments and docstrings removed. It fails every renamed file (`STATUS_REASONS`, line 32), because a comment-only change renames nothing. The refactor's move cards rename files (`git mv`) and must prove the code is unchanged, so the check must pass a rename whose two texts emit the same code. An added or a deleted file still fails, and a renamed file whose code changed fails. This is card F2 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-2f.md`; it lands in stage 1, before any move card.

## context_files

- `../sdd-kit-3/AGENTS.md`, this card
- `scripts/check_code_unchanged.py`, all of it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The shell is zsh. Run every command in the foreground. Stage files by name. Commit and push.

## the commit

One commit. For a file git reports as renamed (`R`), compare the base text at its old path with the working text at its new path, by the same rule as a modified file: AST with docstrings removed for `.py`, `transpileModule` with `removeComments` for `.ts` and `.tsx`. Equal code passes; different code fails with reason `renamed with changed code`. A rename between two suffix kinds (for example `.ts` to `.py`) fails. Added and deleted files fail as before. The module docstring states the new rule for renames, and the success line counts renamed files with the rest. Commit: `scripts/check_code_unchanged.py: a rename whose code is unchanged passes`.

## the rules

- Write no comments of your own; the docstring changes only where the rule for renames changed.
- No other file changes. Lines under 100 columns in lines you write; ruff check and format pass on `scripts`.
- If a check refuses the commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none.

### Invariants

- The vocabulary is not modified.

## artifact contract

### Command exit codes

Run from `substrate-ui/`. Each scratch case is made on a scratch branch or with uncommitted changes, checked with `check_code_unchanged.py HEAD`, and undone; none is committed or pushed.

| Case | Exit | Output |
|---|---|---|
| `git mv harness/shakeout/editor_undo.ts harness/shakeout/zz_editor_undo.ts` | 0 | `code unchanged in 1 file(s)` |
| the same `git mv`, and one changed line of code in the moved file | 1 | names the file, `renamed with changed code` |
| the same `git mv`, and one changed comment line in the moved file | 0 | |
| `git mv` of one `scripts/*.py` file, unchanged | 0 | |
| a new, added `.py` file | 1 | `added` |
| a deleted `.ts` file | 1 | `deleted` |
| `uv run --project ../substrate ruff check scripts`; `ruff format --check scripts` | 0 | |

## signal report

In your final message: the commit's hash; each case's exit code and output; how git's rename detection was asked for (the exact `git diff` arguments) and why.

## close

Closed 2026-12-10 by the supervisor. Commit `7ee3aa54`. Re-run by the supervisor: a `git mv` of `harness/shakeout/editor_undo.ts` passes (`code unchanged in 1 file(s)`), and the same rename with a line of code added fails (`renamed with changed code`). The builder ran every case of the card and one more, a rename across suffixes, which fails. Rename detection is `git diff --name-status -M`, independent of the user's `diff.renames` setting. Builder: Sonnet, high effort; no fault.

Two cards of stage 1 wave 1 do not run as written: test harness 1 T3 deletes `esbuild.config.mjs` and waits for the Architect's decision on deletions (master ruling 23); test harness 1 T25's wave script would duplicate `breakdown/build_breakdown.py`, which already orders the waves and names same-stage cards that write one file (master ruling 24), so T25 folds into it.
