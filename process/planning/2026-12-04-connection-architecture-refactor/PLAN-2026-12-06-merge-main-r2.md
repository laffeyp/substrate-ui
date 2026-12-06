# Merging main into the connection refactor (round 2)

2026-12-06, round 2. Round 1 is in `superseded/`. Change from round 1: substrate 2.0.0 is the project now, and this branch finishes on top of it. Kernel changes are allowed when they fit 2.0.0's design, so card 644 is ported, not dropped, and every name this branch adds to the boundary lands as a pair with substrate's contract list (the Architect, 2026-12-06).

## The ground: substrate 2.0.0

Read in full for this plan, from kernel `main`: `process/AUDIT-2026-12-05-refactor-stages-0-through-13.md`, `process/planning/substrate-boundary-and-runbook-2026-11-09/SEQUENCE-2026-11-09-substrate-refactor.md`, `RESEARCH-2026-11-09-substrate-design-and-boundary-r4.md`. The rules this merge follows:

- **One import seam.** In substrate-ui only `substrate_boundary.py` imports substrate (`tests/test_substrate_import_boundary.py`), and it may not import a module whose path starts with `_`. Substrate commits the list of every name the boundary uses (`tests/substrate_ui_boundary_names.py`) and checks each resolves (`tests/test_substrate_ui_boundary_contract.py`). A name added to the boundary lands as a pair: the boundary line and the list entry, tested together in the worktree pair (SEQUENCE, "Contract test in substrate", "Stages that change the boundary module").
- **The layout is r4's.** Code sits in the module r4 gives it; tests mirror the package (`tests/session/`, `tests/kernel/`, `tests/record/`); import-linter's two contracts hold.
- **Code style (stage 13).** No sprint, card or ticket numbers in `src/`; a comment says what the code cannot.
- **Reading the record.** `substrate.record.Record` is the read model; the free functions in `substrate/kernel/log/record.py` (`read_record`, `resolve_blob_payload`) remain, and 2.0.0's own `session/registry.py` reads through them.
- **Both mains move together.** Substrate's `main` and substrate-ui's `main` are never out of step.

## What each side changed

**Kernel.** `main` (12 commits since `c4a8ca8f`, 406 files) is substrate 2.0.0. This branch's net kernel change is card 644 (`8bb9c4c9`): the turn-index scan in `session/registry.py` reads the record raw and resolves only UserMessage blob stubs (0.47 s against 1.02–1.17 s on the 354 MB dev record, same index), with its test. Cards 645 and 646 and their reverts are net zero.

**substrate-ui.** `main` (4 commits since `4706f544`) repointed `substrate_boundary.py` to 2.0.0 (with `api` as a `SimpleNamespace`), added `tests/test_substrate_import_boundary.py`, changed `tests/test_server.py`'s allow-list, `harness/shakeout/handoff_live.ts` and `tests/.../test_session_opened_k345.py`. It did not touch `server.py`. Checked: every name this branch's code imports through the boundary is exported by `main`'s boundary except `own_interpreter_env` (card 722), which 2.0.0 defines at `substrate/cli/interpreter.py:30`; every `api.<name>` this branch uses is in `main`'s namespace.

## Decisions

1. **Card 644 is ported onto 2.0.0.** In `src/substrate/session/registry.py`'s turn-index scan, the loop reads `read_record(record_root, resolve_blobs=False)` and resolves a UserMessage payload with `resolve_blob_payload(payload, record_root)`, both from `substrate.kernel.log.record`, which the module already imports from (add `resolve_blob_payload` to that import). The comment states what the code does without sprint numbers: the scan reads the record raw because composed-prompt blobs dominate it and it never looks at them; a long UserMessage is a blob stub without `turn_index`, so only that kind is resolved. The test goes into 2.0.0's `tests/session/test_session_registry_lazy_turn_index.py`, named for the behaviour, using 2.0.0's imports. `mypy --strict`, ruff and `lint-imports` hold.
2. **`own_interpreter_env` lands as a pair.** substrate-ui: `main`'s `substrate_boundary.py` whole, plus `from substrate.cli.interpreter import own_interpreter_env` and its `__all__` entry. Substrate: `("substrate.cli.interpreter", "own_interpreter_env")` in `tests/substrate_ui_boundary_names.py` beside `release_python_home`.
3. Any conflict other than these two stops the merge and comes back into this plan.

## Steps

1. Kernel worktree (`worktrees/connection-refactor/substrate`, branch `connection-refactor`): `git merge main`. Resolve `session/registry.py` per decision 1 (2.0.0's function, with card 644's two changes); resolve the test per decision 1. Add the names-list entry (decision 2). Commit.
2. `uv sync` in the kernel worktree (2.0.0 changed `uv.lock`).
3. substrate-ui worktree: `git merge main`; resolve `substrate_boundary.py` per decision 2. Commit.
4. Generated files against 2.0.0: `scripts/gen_kinds.py --check`, `scripts/gen_signals.py --check`; a drift is read before it is regenerated.

## Checks, by the Supervisor, one at a time (logs in `runs/packaged/merge-main/`)

Kernel:
1. `scripts/ci_local.sh` (substrate's full check, the boundary contract test and `lint-imports` included), and the stage-13 search `grep -rE 'sprint K?[0-9]+|card [0-9]+' src/ --include='*.py'` finds nothing.

substrate-ui:
2. `tests/test_substrate_import_boundary.py`, `tests/test_server.py`, ruff, mypy on `server.py`, `scripts/check_complexity.py`, the dead-code check.
3. `npm run test:py`.
4. `npm run build`, `npm run test:unit`.
5. The parity tests: `test:file-parity`, `test:fetch-parity`, `test:daemon-fetch-parity`, `test:daemon-events-parity`, `test:request-deadlines`, `test:search-worker-stall`, `test:pool-lanes`, `test:window-host`.
6. `npm run golden-master`, `npm run gate:window-trace`.
7. `npm run gates:electron`.
8. Packaged commands 8 to 16 and `language_load` against the bundle.

A failure is diagnosed from its output against 2.0.0's design and fixed in the way that design places it: in this branch's code, or in the kernel where 2.0.0 puts the thing, landing as a pair.

## Landing

Both branches land together, kernel first, then substrate-ui, so the two mains never differ. Landing and runbook commands 17 and 17a (they quit the installed Substrate and Substrate Next) follow the checks.
