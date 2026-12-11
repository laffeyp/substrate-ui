---
id: 9
card: test harness 1 T26
status: closed
pass_kind: tooling
---

# Sprint 9 — per-card baseline entries

## scope

Cards that run side by side in separate worktrees would collide on the shared baseline files when they merge. So a card writes its baseline changes to a file of its own, and one fold at each stage's end merges them into the shared files (master plan section 10).

- `scripts/baselines/entries/<card>.json`: one card's changes. Shape: `{"file_size": {path: count | null}, "names": {path: count | null}, "private_imports": {path: count | null}, "product_imports": {"add": [path], "remove": [path]}}`; every key optional. A count replaces the shared value for that path; `null` removes the path.
- The readers take the shared file and then every entry, in file-name order: `scripts/check_file_size.py`, `scripts/check_names.py`, `scripts/check_private_imports.py` (their baselines in `scripts/baselines/`), and `.dependency-cruiser.cjs` (its product list, `harness/library/product_imports.json`).
- `scripts/fold_entries.py` writes each entry into the shared files and deletes the entries.

This is card T26 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md`.

## context_files

- `../sdd-kit-3/AGENTS.md`, this card
- `scripts/check_file_size.py`, `scripts/check_names.py`, `scripts/check_private_imports.py`, `scripts/source_files.py`, all of each
- `.dependency-cruiser.cjs`, the lines that read the product list

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The shell is zsh. Run every command in the foreground. Stage files by name. Commit and push after each commit. Never use bare `git stash`.

## the commits

1. **`scripts/baselines/entries.py`:** `merged(name, shared)` returns a baseline with every entry applied, by the rule above; and the folder `scripts/baselines/entries/` with a `.gitkeep`. The three checkers load their baseline through it. Commit: `scripts/baselines/entries.py: a card's baseline changes in a file of its own`.
2. **`.dependency-cruiser.cjs`:** the product list is `product_imports.json` with every entry's `add` and `remove` applied. Commit: `.dependency-cruiser.cjs: the product list takes each card's entry`.
3. **`scripts/fold_entries.py`:** applies every entry to the shared files, sorted and in the files' current format, then deletes the entry files. Commit: `scripts/fold_entries.py: entries folded into the shared baselines`.

## the rules

- Write no comments of your own. New files carry the two SPDX lines and a one-line docstring or header.
- Python 3.12, standard library only; lines under 100 columns; ruff check and format pass on `scripts`. `npm run lint`, `npm run cycles` pass.
- The `--update` option of each checker still writes the shared baseline.
- If a check refuses a commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none.

### Invariants

- The vocabulary is not modified.

## artifact contract

### Command exit codes

Run from `substrate-ui/`. Scratch entries are made uncommitted and removed at the end; `git status` is clean afterwards but for `runs/refactor/chain-F-end/`.

| Case | Exit | Output |
|---|---|---|
| the three checkers, no entries | 0 | today's counts (53 files; 2,668 names in 722 files; 193 in 106 files) |
| a planted 501-line file under `scripts/`, git-added, and an entry `scripts/baselines/entries/zz_a.json` holding its size; `check_file_size.py` | 0 | |
| the same file with no entry | 1 | names the file |
| two entries, `zz_a.json` (that file's size) and `zz_b.json` (a lower `names` count for one file that has findings, matching a scratch fix of one name), then `fold_entries.py`; then the checkers | 0, then 0 | the shared files hold both changes; the entries are gone |
| an entry adding a product path, and a scratch harness import of it; `npm run cycles` | 0 | |
| `ruff check scripts`, `ruff format --check scripts`, `npm run lint`, `npm run cycles` | 0 | |

## signal report

In your final message: each commit's hash; each case's exit code and output; the shared files' `git diff` after the fold case, before you restore them.

## amendment, before the first commit

The first builder's commit was refused, and nothing is committed. Its work is on disk: `scripts/baselines/entries.py`, `scripts/baselines/entries/.gitkeep`, and the three checkers loading their baselines through `merged`. Read that work, keep what meets this card, and commit it as commit 1.

The checkers fail at HEAD, for two causes the earlier sprints left:

- `harness/shakeout/lib/server.ts:68` declares `portArg`, which `check_names.py` rejects (`arg`). Commit 0, before commit 1: rename it `portArgument`. Commit: `harness/shakeout/lib/server.ts: portArgument, a full-word name`.
- `harness/gate_index.ts` grew past its baseline (1,370 lines at 100 columns). The gate index is the harness's data, a list of entries, as `harness/library/product_imports.json` is, and data files are skipped by the size and name checkers (master plan ruling 20). In commit 1, `scripts/source_files.py` skips `harness/gate_index.ts` as it skips `product_imports.json`, and its entries leave the three baselines.

So the first case of the table reads: the three checkers, no entries, exit 0.

Commit messages carry no `Co-Authored-By` trailer and no attribution of any kind.

## close

Closed 2026-12-10 by the supervisor. Commits `dda3fc99`, `65f4ef44`, `c0a18d06`, `fb2340ab`. Re-run by the supervisor: the three checkers exit 0 (52 files over 500, the gate index now skipped as data; 2,668 names in 722 files; 193 private imports in 106 files); lint and cycles exit 0; no commit carries attribution; the tree is clean. The builder ran every case of the card, and two more on the fold (a product add and remove; a `null` count). Accepted beyond the card: three long lines of `server.ts` wrapped and two stale suppressions pruned after the rename; `apply_products` held back until its first caller, for the dead-code hook. The first builder (Sonnet, low effort) put a `Co-Authored-By` trailer on its commit against the Architect's rule, and the commit was refused; a second builder (Sonnet, high effort) finished from its uncommitted work. Sonnet at high effort builds from here: high made no fault, medium pushed a crash it then fixed, low broke the attribution rule.
