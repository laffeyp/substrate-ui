# Merging main into the connection refactor

2026-12-06. The substrate refactor finished and landed on both repositories' `main` while this refactor ran on `connection-refactor`. Substrate 2.0.0 is final; this branch adjusts to it, and nothing in the kernel is redesigned to suit this branch.

## What each side changed

**Kernel (`substrate`).** `main` holds the substrate refactor, stages 0 to 13: 12 commits since this branch's base `c4a8ca8f`, 406 files. `substrate/api.py` and `substrate/app.py` are deleted; modules moved under `kernel/` and other new homes. This branch's kernel commits are card 644 (`8bb9c4c9`, the turn-index scan reads the record raw) and cards 645 and 646 with their reverts, so its only net change is card 644.

**substrate-ui.** `main` has 4 commits since this branch's base `4706f544`: `substrate_boundary.py` repointed to 2.0.0's homes (with `api` rebuilt as a `SimpleNamespace` of the names `server.py` uses), `tests/test_substrate_import_boundary.py` (new: the boundary may not import a module whose path starts with `_`), `tests/test_server.py` (drops `substrate.api` and `substrate.app` from the sanctioned set), `harness/shakeout/handoff_live.ts` (imports from the new homes), `tests/.../test_session_opened_k345.py`. `main` did not touch `server.py`. This branch has 101 commits; every kernel name its code uses comes through `substrate_boundary.py`.

## What was checked before this plan

- Every name this branch's code imports from `substrate_boundary` is exported by `main`'s boundary, except `own_interpreter_env` (card 722 added it), which 2.0.0 still defines at `substrate/cli/interpreter.py:30`.
- Every `api.<name>` that `server.py`, `language_child.py` and `tests/test_reread_endpoints_characterization.py` use exists in `main`'s `api` namespace.
- `language_view` is still at `substrate/session/language_view.py:87`; `read_record` at `substrate/kernel/log/record.py`.
- A trial merge (aborted) gave one conflict per repository: kernel `src/substrate/session/registry.py` (card 644's line against 2.0.0's moved `read_record`), substrate-ui `substrate_boundary.py` (card 722's added import against `main`'s rewrite).

## Decisions

1. **Card 644 is not carried.** It saved about 0.6 s on one scan per session on a 354 MB record and changed the kernel; 2.0.0 is final, and the saving does not justify a kernel change. The kernel branch is reverted to carry nothing, so the kernel side of the merge is `main` unchanged. Record on the BLACKBOARD.
2. **`substrate_boundary.py` takes `main`'s file whole**, plus one import line `from substrate.cli.interpreter import own_interpreter_env` and its `__all__` entry. No other edit.
3. No conflict is resolved by hand beyond these two; any other conflict stops the merge and goes back into this plan.

## Steps

1. Kernel worktree (`worktrees/connection-refactor/substrate`, branch `connection-refactor`): `git revert 8bb9c4c9` (card 644 and its test), then `git merge main`. Expected: no conflict, and `git diff main` empty. If not empty, stop.
2. Kernel environment: `uv sync` in the kernel worktree (2.0.0 changed `uv.lock`).
3. substrate-ui worktree: `git merge main`; resolve `substrate_boundary.py` per decision 2; no other file.
4. Generated files against 2.0.0: `scripts/gen_kinds.py --check`, `scripts/gen_signals.py --check`; if a generator reports drift, regenerate and read the diff before committing it.
5. Commit the merge in each repository.

## Checks, in this order, by the Supervisor, one at a time

Logs in `runs/packaged/merge-main/`.

1. Import contract and boundary: `tests/test_substrate_import_boundary.py`, `tests/test_server.py`, ruff, mypy on `server.py`, `scripts/check_complexity.py`, the dead-code check.
2. `npm run test:py` (full Python suite).
3. `npm run build`, `npm run test:unit`.
4. The parity tests: `test:file-parity`, `test:fetch-parity`, `test:daemon-fetch-parity`, `test:daemon-events-parity`, `test:request-deadlines`, `test:search-worker-stall`, `test:pool-lanes`, `test:window-host`.
5. `npm run golden-master`, `npm run gate:window-trace`.
6. `npm run gates:electron` (the full chain, load gates and the 193,605-envelope drawing run included).
7. Packaged commands 8 to 16 and `language_load` against the bundle.

A failure is diagnosed from its output and the kernel's 2.0.0 changes, then fixed in this branch's code. A fix that would need a kernel change stops and is reported.

## After the checks

Landing `connection-refactor` on `main` in both repositories, and runbook commands 17 and 17a (they quit the installed Substrate and Substrate Next), wait for the Architect's word.
