---
id: 12
card: window-editor W0
status: closed
pass_kind: tooling
---

# Sprint 12 — the window and editor's checks, and one shape script

## scope

The window and editor plan (`process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-window-editor.md`, section 3) names ten checks that hold its target. Its new folders (`web/window/`, `web/editor/`, `web/views/`, `web/surface/`) do not exist yet; most checks are written now so they hold from the first card that fills a folder.

One script, not two. Sprint 1's `scripts/check_harness_shape.py` reports the harness's shape counts. A second script for the window would repeat it (master plan ruling 24). So it becomes `scripts/check_shape.py`, holding one table of checks per layer plan (`--layer harness`, `--layer window-editor`; with no `--layer`, every table), and the window's checks join it.

What this sprint adds, from section 3:
- **Check 1:** the dependency-cruiser rules `surface-only-controller`, `views-not-up`, `editor-not-window`, `controller-not-surface`, `window-only-from-entry`, as written there. `no-old-folders` is not added: `web/app/` and `web/reveal/` hold the page today; window-editor M7 adds it when they are empty.
- **Checks 2, 3, 4, 6:** counts in `check_shape.py --layer window-editor`, from the greps written there, over `git ls-files`.
- **Check 5:** `tools/globalthis_allowed.txt`, empty today (its folders hold no file), and its count in `check_shape.py`.
- **Check 7:** `scripts/check_names.py --retired lens,fold <paths>`: an option that reports identifiers holding a retired word, matched as a whole word after splitting at `_` and case changes, so `folder` is not `fold`. And the count of `git ls-files web/app web/reveal` in `check_shape.py`, which falls to 0 at M7.
- **Check 9:** the short names the plan lists that `scripts/abbreviations.json` lacks, added as words: `ctl`, `cw`, `dd`, `fp`, `fsnap`, `gut`, `lg`, `mt`, `offs`, `rh`, `sid`, `st`, `vs`, `ws`. The findings they add are held through this card's entry, `scripts/baselines/entries/window-editor-W0.json` (sprint 9), not by rewriting the shared baseline.

Not in this sprint: check 8 is `check_file_size.py`, which exists; check 10's spec globs land with M1, when the folders first hold specs; the 19 specs that belong to other layers move in those layers' cards.

## context_files

- `../sdd-kit-3/AGENTS.md`, this card
- the window and editor plan, section 3 only
- `scripts/check_harness_shape.py`, `scripts/check_names.py`, `scripts/baselines/entries.py`, `.dependency-cruiser.cjs`, all of each

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The shell is zsh. Run every command in the foreground. Stage files by name. Commit and push after each commit. Never use bare `git stash`. Commit messages carry no attribution.

## the commits

1. `git mv scripts/check_harness_shape.py scripts/check_shape.py`, its checks in a `harness` table; every reference follows (the sprint cards and plans in `process/` excepted). Commit: `scripts/check_shape.py: the shape checks, one table per layer plan`.
2. The window's counts (checks 2, 3, 4, 5, 6, and check 7's folder count) in a `window-editor` table; `tools/globalthis_allowed.txt`. Commit: `scripts/check_shape.py: the window and editor's counts`.
3. `scripts/check_names.py --retired` and the new words in `abbreviations.json`, with `entries/window-editor-W0.json`. Commit: `scripts/check_names.py: retired words, and the window's short names`.
4. The five dependency-cruiser rules. Commit: `.dependency-cruiser.cjs: the window, editor, views and surface layers`.

## the rules

- Write no comments of your own beyond each rule's `comment`, which states what it forbids.
- Lines under 100 columns; ruff check and format pass on `scripts`; `npm run lint`, `npm run cycles` pass.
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
| `python3 scripts/check_shape.py --layer harness` | 0 | the same 24 counts `check_harness_shape.py` printed at `83780a83` |
| `python3 scripts/check_shape.py --layer window-editor` | 0 | each count; the `web/app web/reveal` count is today's file count |
| `python3 scripts/check_names.py` | 0 | the shared baseline plus the W0 entry hold every finding |
| `python3 scripts/check_names.py --retired lens,fold web` | 0 | each finding, report mode; `folder` names are not among them |
| `npm run cycles`, `npm run lint`, `npm run build` | 0 | |
| `python3 scripts/check_file_size.py`, `check_private_imports.py`, `check_gate_index.py` | 0 | |

## signal report

In your final message: each commit's hash; each command's exit code and output; how many findings the new short words added, by file count.

## close

Closed 2026-12-10 by the supervisor. Commits `8fa00353`, `537d46b3`, `831b9a79`, `374f9152`, `eda600e7`. Re-run by the supervisor: `check_shape.py` prints 30 counts (24 harness, unchanged; 6 window-editor, `old_folder_files 213`); the four checkers, lint and cycles exit 0; `--retired lens,fold` flags no `folder` name. The 14 short words add 797 findings in 293 files, held by `entries/window-editor-W0.json`. Accepted beyond the card: commit `eda600e7`, so the baseline entries do not count as importers of the shakeout library. Open, for the cards that rename `lens` and `fold`: `--retired` reads declared names only, so an object key such as the editor's column `fold` passes it; those cards search for the word directly. Builder: Sonnet, high effort; no fault.
