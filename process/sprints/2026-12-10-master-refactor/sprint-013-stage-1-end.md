---
id: 13
card: test harness 1 T27.1
status: closed
pass_kind: tooling
---

# Sprint 13 — the end of stage 1: entries folded, checks wired, the full suite run

## scope

Stage 1 built the checks every later card is graded by. This sprint ends the stage:

1. **Fold the entries.** `python3 scripts/fold_entries.py` folds `scripts/baselines/entries/window-editor-W0.json` into the shared baselines.
2. **Wire the checks.** `.pre-commit-config.yaml` gains hooks for `scripts/check_file_size.py`, `scripts/check_names.py`, `scripts/check_private_imports.py` and `scripts/check_gate_index.py`, each as `uv run --project ../substrate python scripts/<name>.py`, `language: unsupported`, `pass_filenames: false`, beside the existing `complexity-python` hook. CI runs `pre-commit run --all-files` (`.github/workflows/ci.yml:130`), so the hooks run in CI too.
3. **Lint the scripts.** `package.json`'s `lint` becomes `eslint web/ harness/ electron/ scripts/`; today's `max-len` and `id-length` findings under `scripts/` go to `eslint-suppressions.json` with `npx eslint scripts/ --suppress-rule max-len --suppress-rule id-length`, and any other finding is fixed or reported.
4. **The full suite, once.** Run, from `substrate-ui/`: `npm run test:py`, `npm run test:unit`, `npx tsx harness/vm_smoke.ts`, `npm run gates:electron`. Then the side-by-side check of master plan section 10: `npm run gates:electron` in this worktree and in a second worktree of the same commit at once (`git worktree add` under the session's scratch folder, with `npm ci` there; remove that worktree afterwards with `git worktree remove`). A long run goes in the background and is waited on; do not cut it short.

This is card T27.1 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md`.

## known failures

- `npx tsx harness/shakeout/run.ts` exits 1 on 9 bugs its flows report (4 in `slash_router`, 5 in `cli_discovery`), present before stage 1 (sprint 6's close). `gates:electron` runs it first (`run_c_1`), so the set stops there. Enter `run_c_1` in `harness/gate_index.ts`'s `knownFailing` with expiry `test harness 1 T28` (a new card for those 9 bugs, which you name in the report, not fix), so the set runs on; that is the shape `run_gates.ts` was built for.
- Any other failure: report it with its output and whether it fails the same way at `53c7e2ff` (before stage 1). Do not fix product code in this sprint.

## context_files

- `../sdd-kit-3/AGENTS.md`, this card
- `.pre-commit-config.yaml`, `package.json` (scripts), `harness/gate_index.ts` (its `knownFailing`), `scripts/fold_entries.py`

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The shell is zsh. Stage files by name. Commit and push after each commit. Never use bare `git stash`. Commit messages carry no attribution.

## the commits

1. `scripts/baselines/*.json`: the fold. Commit: `scripts/baselines: stage 1's entries folded`.
2. `.pre-commit-config.yaml`: the four hooks. Commit: `.pre-commit-config.yaml: size, names, private imports and the gate index checked on every commit`.
3. `package.json`, `eslint-suppressions.json`: scripts linted. Commit: `package.json: lint covers scripts/`.
4. `harness/gate_index.ts`: `run_c_1` known failing, expiry T28. Commit: `harness/gate_index.ts: the flows' nine known bugs, held until T28`.

## the rules

- Write no comments of your own beyond each hook's `name` and `description`, which state what it checks.
- If a check refuses a commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none new; the gates' own tags, unchanged.

### Invariants

- The vocabulary is not modified.

## artifact contract

### Command exit codes

| Command | Exit | Output |
|---|---|---|
| `ls scripts/baselines/entries/` after the fold | 0 | `.gitkeep` only |
| `uvx pre-commit@4.7.0 run --all-files` | 0 | the four new hooks among the passed |
| `npm run lint`, `npm run build`, `npm run cycles` | 0 | |
| `npm run test:py`, `npm run test:unit`, `npx tsx harness/vm_smoke.ts` | 0 | the pass counts |
| `npm run gates:electron` | 0 | every gate's line; `run_c_1` reported apart as known failing |
| `npm run gates:electron` in two worktrees at once | 0 and 0 | both pass |

## signal report

In your final message: each commit's hash; each command's exit code, duration and pass counts; every failure with its output and whether it fails the same way at `53c7e2ff`.

## close

Closed 2026-12-10 by the supervisor. Commits `70e09978` (entries folded; `entries/` holds `.gitkeep` only), `583dbdec` (four checks in the commit hook, so in CI), `908b932f` (lint covers `scripts/`), `291d3aa8` and `8b08ca96` (the flows' nine bugs held, then released: `run_c_1` passes when run as `gates:electron` runs it, `SHAKEOUT_AXIS=C SHAKEOUT_RUNS=1`). Re-run by the supervisor: the four checkers, lint, cycles and build exit 0. Item 4, the full suite, was stopped part-way and is dropped: the plan now runs tests only for the code that changed (`scripts/smallest_test_set.ts`, section 9 item 5 and section 10). For this sprint's changes that set is empty: no spec, no gate. The builder was stopped before its report; its two scratch worktrees were removed.
