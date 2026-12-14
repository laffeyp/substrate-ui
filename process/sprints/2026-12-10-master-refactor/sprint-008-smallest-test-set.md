---
id: 8
card: test harness 1 T24
status: closed
pass_kind: tooling
---

# Sprint 8 — the smallest test set per change

## scope

Each card runs the tests that cover the code it touched, and the full suite runs only at a stage's end (master plan section 10). This sprint writes the tool that names that set: `scripts/smallest_test_set.ts`. From the files a change touches, it prints the specs and the gates to run, and with `--run` runs them.

- **Specs** (`*.spec.ts` under `web/` and `electron/`, run by `npm run test:unit`, and `tests/*.py`, run by pytest): a spec is selected when it reaches a changed file through imports. For TypeScript, use dependency-cruiser's graph (`npx depcruise web electron harness --config .dependency-cruiser.cjs --output-type json`). For Python, a `tests/*.py` file is selected when it imports a changed module, followed through imports of the daemon's own modules (parse with Python's `ast` in a small helper, or by `grep` of import lines; say which in the report).
- **Gates** (the entries of `harness/gate_index.ts`): an entry may carry `drives`, a list of path prefixes of the product code it drives (for example `electron/main` or `web/app/editor/`). A gate is selected when a changed file starts with one of its `drives`. An entry with no `drives` drives everything: it is selected by any change under `web/`, `electron/`, `daemon/`, `server.py` or `harness/`. No entry has `drives` today; later cards add them gate by gate, and each one added makes the set smaller.
- A change only to files outside `web/`, `electron/`, `daemon/`, `server.py`, `tests/` and `harness/` (for example `process/` or `scripts/`) selects nothing.

This is card T24 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md`.

## context_files

- `../sdd-kit-3/AGENTS.md`, this card
- `harness/gate_index.ts` (its type and the first 40 entries), `harness/run_gates.ts`, all of it
- `package.json`: the scripts `test:unit` and `test:py`

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The shell is zsh. Run every command in the foreground. Stage files by name. Commit and push after each commit. Never use bare `git stash`.

## the commits

1. **`harness/gate_index.ts`:** the entry type gains `drives?: string[]`. No entry sets it. Commit: `harness/gate_index.ts: an entry may name the product code it drives`.
2. **`scripts/smallest_test_set.ts`:** `npx tsx scripts/smallest_test_set.ts [--base <rev>] [--run]`. The changed files are `git diff --name-only <base>` (default `HEAD`, which takes the working tree's changes) plus untracked files from `git ls-files --others --exclude-standard`. It prints one line per selected spec and gate, grouped under `specs:` and `gates:`. With `--run` it runs the TypeScript specs through vitest by path, the Python tests through `uv run --project ../substrate python -m pytest <paths> -q`, and the gates through `npx tsx harness/run_gates.ts` with the selected names (add a `--names a,b,c` option to `run_gates.ts` for that). Commit: `scripts/smallest_test_set.ts: the specs and gates a change reaches`.

## the rules

- Write no comments of your own. New files carry the two SPDX lines and a one-line header.
- Lines under 100 columns; `npm run lint`, `npm run build`, `npm run cycles` pass. Python, if any, passes ruff check and format.
- If a check refuses a commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none.

### Invariants

- The vocabulary is not modified.

## artifact contract

### Command exit codes

Run from `substrate-ui/`. Each scratch change is made uncommitted, measured, and undone.

| Case | Exit | Output |
|---|---|---|
| no change, `npx tsx scripts/smallest_test_set.ts` | 0 | `specs:` and `gates:` both empty |
| a comment line added to `electron/main.ts` | 0 | the Electron specs that import `electron/main.ts` (directly or not), and every gate (none has `drives` yet) |
| a comment line added to `web/app/derive/panes.ts` | 0 | the specs that reach it, including `web/app/__tests__/` specs that import it |
| a comment line added to `daemon/http/exchange.py` (or the daemon module holding `Exchange`) | 0 | the `tests/*.py` that reach it, and every gate |
| a line added to `process/planning/README.md` | 0 | both empty |
| a scratch `drives: ["web/app/derive/"]` on one gate entry, and the `panes.ts` change | 0 | that gate among the gates; then revert |
| `npm run lint`, `npm run build`, `npm run cycles` | 0 | |

## signal report

In your final message: each commit's hash; each case's exit code and the counts of specs and gates selected; how Python imports were followed.

## close

Closed 2026-12-10 by the supervisor. Commits `8839af80`, `9d0b2af7`, `421e9de4`. Re-run by the supervisor: no change selects nothing; a change to `web/app/derive/panes.ts` selects `panes.spec.ts` and `editor_groups.spec.ts`; a change to `daemon/exchange.py` selects 98 Python tests. Two departures trace to the card, not the builder: the project runs its specs with `tsx --test` (vitest is not installed), and no spec exists under `electron/`. Python imports are followed by regex over import lines; modules loaded by path are not followed. One fault: commit `9d0b2af7` read `isTest` before declaring it and crashed on any Python change; the builder found it on the card's own case and fixed it in `421e9de4`, so the branch held the crash for one commit. Builder: Sonnet, medium effort.
