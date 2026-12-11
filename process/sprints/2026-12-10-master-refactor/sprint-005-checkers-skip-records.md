---
id: 5
card: test harness 1 T22, correction
status: closed
pass_kind: tooling
---

# Sprint 5 — the checkers skip the record folders

## scope

`scripts/source_files.py` lists the source files the three checkers read. It still lists 26 tracked files under `runs/`, `process/` and `docs/` in the two repositories: run records, planning documents and their code samples, not source. The master plan's inventory excludes those three folders (`process/planning/2026-12-10-master-refactor/PLAN-2026-12-10-master-refactor.md`, section 5). This sprint makes the listing exclude them too, and rebuilds the three baselines without them.

## context_files

- `../sdd-kit-3/AGENTS.md`, this card
- `scripts/source_files.py`, all of it

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The shell is zsh. Run every command in the foreground. Stage files by name. Commit and push.

## the commit

One commit. In `scripts/source_files.py`, a path is skipped when its first part, inside its repository, is `runs`, `process` or `docs`. Then rebuild each baseline with its checker's `--update`: `scripts/baselines/file_size.json`, `names.json`, `private_imports.json`. Commit: `scripts/source_files.py: run records and planning documents are not source`.

## the rules

- Write no comments. Lines under 100 columns; ruff check and format pass on `scripts`.
- The only files changed are `scripts/source_files.py` and the three baselines.
- If a check refuses the commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none.

### Invariants

- The vocabulary is not modified.

## artifact contract

### Command exit codes

Run from `substrate-ui/`.

| Command | Exit | Output |
|---|---|---|
| `python3 scripts/source_files.py \| grep -cE '^substrate(-ui)?/(runs\|process\|docs)/'` | 1 | `0` |
| `python3 scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py` | 0 | each count; each no greater than before (54 files; 2,700 names in 733 files; 198 in 107) |
| `uv run --project ../substrate ruff check scripts`; `ruff format --check scripts` | 0 | |

## signal report

In your final message: the commit's hash; each command's exit code and output; each baseline's counts before and after.

## close

Closed 2026-12-10 by the supervisor. Commit `928aeff8`. Re-run by the supervisor: no listed path under `runs/`, `process/` or `docs/`; the checkers exit 0 at 53 files over 500, 2,668 names in 722 files and 193 private imports in 106 files, each lower than before. The diff is the card: `SKIPPED_TOP` and its test in `skipped()`, and three baselines. Builder: Opus 5.5, low effort; 54,310 tokens; 38 s; 5 tool calls.
