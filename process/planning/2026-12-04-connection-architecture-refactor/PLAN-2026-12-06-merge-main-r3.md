# Merging main into the connection refactor (round 3)

2026-12-06, round 3. Round 2 is in `superseded/`. Change from round 2: steps 1 to 4 are done (kernel `cf6fc742`, substrate-ui `69676c4b`), substrate's full check passes, and the substrate-ui checks found faults that `main`'s port of substrate-ui to 2.0.0 carries. This round lists them and fixes them in 2.0.0's terms. Round 2's ground (the rules of substrate 2.0.0) stands unchanged.

## What the checks found (`runs/packaged/merge-main/`)

Passed: the parity tests, `test:unit`, `golden-master`, `gate:window-trace`, packaged commands 11 to 16, `language_load` on the bundle (an older bundle). Failed: lint (mypy), `test:py` (27 of 608), `build`, `gates:electron`, `pack:dev`, command 10.

Each failure was run on a clean pair of `main` checkouts (`worktrees/main-check/`): the 12 failing test files that exist on `main` fail there identically. The audit of 2.0.0 ran substrate-ui's two boundary test files, not its full suite. Two faults in `main`'s `substrate_boundary.py` and the tests that reach through it cause every failure:

1. **`language_view` is the module, not the function.** `main`'s boundary has `from substrate.session import language_view, workspace`, which in 2.0.0 binds the module `substrate/session/language_view.py`; the function is `substrate.session.language_view.language_view`. `main`'s `server.py` calls it (`view = language_view(record_root)`, fails at run time); this branch's `language_child.py` calls it twice (mypy: "Module not callable", which stops `build` and `pack:dev`). Failing because of it: the language route tests (`test_language_route_168`, `test_language_shift_route_172`, `test_session_language_single_flight`, `test_reread_endpoints_characterization`) and all of `test_language_in_child_722`.
2. **Tests and one harness fixture use names `main`'s `api` namespace lacks.** `main` kept `api` as a `SimpleNamespace` for `server.py` only. Missing: `PRODUCER_STARTED` (`tests/_serving.py`'s `wait_model_started`, which catches the error and retries to its deadline, so every test that waits for a model start times out: `test_end_interrupts_running_turn_107`, `test_shutdown_interrupts_running_turn_101`, `test_server_piece_b_review_folds`, `test_server_session_interrupt`); `PerEvent`, `any_of`, `pause_await_input`, `quiescence` (`test_server_session_interrupt`); `threshold_count` (`test_server_composition_111`); `all_completed` (`harness/shakeout/fixtures/write_session_shapes.py`, which stops `gates:electron`). And `tests/test_session_registry_boot_scan_preserves_ended.py` patches `registry.api.read_record`; 2.0.0's registry imports `read_record` directly.

## Decisions

1. **The boundary imports the function:** `from substrate.session.language_view import language_view`. Pair: substrate's `tests/substrate_ui_boundary_names.py` entry `("substrate.session", "language_view")` becomes `("substrate.session.language_view", "language_view")`, and the contract test's path count is updated if it changes.
2. **Tests import the names from `substrate_boundary`, not through `api.`** 2.0.0 deleted `api`; `main`'s port kept the namespace for `server.py` only, and widening it would grow the compatibility surface stage 13 removed. Six of the seven names are already boundary exports; `all_completed` is added (`from substrate.termination import all_completed`, and `__all__`), with its pair `("substrate.termination", "all_completed")` in substrate's list.
3. **The boot-scan test patches `registry.read_record`,** the name 2.0.0's registry reads through.
4. These fixes land on this branch, which lands on `main`; they correct `main`'s port and change no kernel behaviour.

## Steps

1. Kernel worktree: decisions 1 and 2's list entries (and the contract test's counts). Run `tests/test_substrate_ui_boundary_contract.py`. Commit.
2. substrate-ui: decision 1's import; decision 2 in `tests/_serving.py`, `tests/test_server_session_interrupt.py`, `tests/test_server_composition_111.py`, `harness/shakeout/fixtures/write_session_shapes.py`, and the boundary's `all_completed`; decision 3 in the boot-scan test. Grep substrate-ui (outside `_deprecated/`, `build/`, `runs/`) for any other `api.<name>` not in the namespace; none may remain. Commit.
3. Remove the `worktrees/main-check/` pair.

## Checks

Round 2's list, in order, from substrate's `scripts/ci_local.sh` (now with substrate-ui's merged boundary in place before it starts) through packaged commands 8 to 16 and `language_load` on a fresh bundle. Landing as round 2 states.
