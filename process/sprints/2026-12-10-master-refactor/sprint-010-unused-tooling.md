---
id: 10
card: test harness 1 T3
status: closed
pass_kind: tooling
---

# Sprint 10 — the unused build config goes; the design renderer joins the scripts

## scope

- `esbuild.config.mjs` builds paths that no longer exist, and nothing runs it. It is deleted.
- `harness/design/render_frames.ts` renders the design frames; it is a script, not a gate. It moves to `scripts/render_design_frames.ts`, unchanged except its usage lines (6, 22), which name its new path.

Every reference to either old path in a tracked file follows. This is card T3 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md`.

## context_files

- `../sdd-kit-3/AGENTS.md`, this card
- `esbuild.config.mjs` and `harness/design/render_frames.ts`, all of each
- every tracked file `git grep -l "esbuild.config\|harness/design"` names, outside `process/` and `runs/`

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The shell is zsh. Run every command in the foreground. Stage files by name. Commit and push. Never use bare `git stash`. Commit messages carry no attribution.

## the commits

1. `git rm esbuild.config.mjs`, and every reference to it (a script in `package.json`, a list in a config) removed. Commit: `esbuild.config.mjs deleted: it built paths that no longer exist`.
2. `git mv harness/design/render_frames.ts scripts/render_design_frames.ts`; its usage lines and every reference follow; `harness/gate_index.ts`, `harness/library/product_imports.json` and `.dependency-cruiser.cjs` follow if they name it. Commit: `scripts/render_design_frames.ts: the design renderer, from the harness`.

## the rules

- Write no comments of your own.
- If a check refuses a commit, fix the cause. If the harness denies a command, stop and report it.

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
| `git grep -l "esbuild.config\|harness/design" -- ':!process' ':!runs'` | 1 | nothing |
| `uv run --project ../substrate python scripts/check_code_unchanged.py HEAD~1` after commit 2 | 0 | the move's code unchanged, or only its usage lines, which the report names |
| `npm run build`, `npm run lint`, `npm run cycles` | 0 | |
| the three checkers in `scripts/` (`check_file_size.py`, `check_names.py`, `check_private_imports.py`) and `check_gate_index.py` | 0 | |

## signal report

In your final message: each commit's hash; each command's exit code and output; every file that referred to either path.

## close

Closed 2026-12-10 by the supervisor. Commits `dda647a4`, `4088499b`. Re-run by the supervisor: `esbuild.config.mjs` is gone; no tracked file outside `process/`, `runs/` and `BLACKBOARD.md` names either old path; the moved file differs in three lines: its two usage lines and `REPO_ROOT` (`join(__dirname, "..")`), which the move requires, since the file now sits one folder shallower. Both failures the builder reported trace to the card: it said only the usage lines change, and its `git grep` did not leave out `BLACKBOARD.md`, whose sprint-403 entry names the old path and stays as written. The checkers, `check_gate_index.py`, build, lint and cycles exit 0. Open, for the stage-end card: `npm run lint` covers `web/`, `harness/` and `electron/`, not `scripts/`, so `scripts/*.ts` go unlinted. Builder: Sonnet, high effort; no fault.
