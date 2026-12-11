---
id: 40
card: substrate tests 1-P3
status: closed
pass_kind: functional
---

# Sprint 040 — The frame pin becomes a public test assertion

## scope

`tests/_characterization_361.py` holds a frame pin: it normalises a run's frames and compares them with a committed fixture. Its callers will be split across two repositories, and substrate-ui's tests cannot import substrate's `tests` package, so the pin moves into the public `src/substrate/testing.py` and `tests/_characterization_361.py` is deleted.

- `normalize(envs, *, workspace_paths=(), drop_fields=("wall_ms",))`: the scrub list (about `_characterization_361.py:48-68`) becomes parameters, because `wall_ms` and the workspace path are not kernel nouns.
- `pin_frames(fresh, fixture: Path, *, order_invariant=False)`: the pin (about 71-110). The fixture path is the caller's argument, not a module constant (`FIXTURE_DIR`). It reads the regenerate flag `SUBSTRATE_REGENERATE_FIXTURES`.
- The module docstring (about 3-31) is the spec; carry its meaning into `testing.py`'s docstrings for the two functions, in present tense, with no history.
- The callers switch to `substrate.testing`: `tests/cli/test_cli_failure_surfacing.py`, `tests/kernel/test_kernel_failure_frames_367.py`, `tests/kernel/test_resume.py`, `tests/language/test_language_producer_310.py`, `tests/session/test_fragment_source_failure_handling.py`, `tests/session/test_interrupt_e2e.py`, `tests/session/test_mcp_channel_284.py`, `tests/session/test_settings_change_characterization_361.py`. Each passes its own fixture path.

This is card 1-P3 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (in substrate-ui). Line numbers are from when the plan was written; read the files and find the code.

## files

`src/substrate/testing.py`, `tests/_characterization_361.py (deleted)`, `tests/cli/test_cli_failure_surfacing.py`, `tests/kernel/test_kernel_failure_frames_367.py`, `tests/kernel/test_resume.py`, `tests/language/test_language_producer_310.py`, `tests/session/test_fragment_source_failure_handling.py`, `tests/session/test_interrupt_e2e.py`, `tests/session/test_mcp_channel_284.py`, `tests/session/test_settings_change_characterization_361.py`, in the substrate repository. No other file.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate` run `git worktree add ../card-p3 -b card/p3 modular-refactor`, and work in `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-p3`. Run `uv sync --extra dev` there once. Commit on `card/p3` and push it (`git push -u origin card/p3`). Do not merge it. Do not remove the worktree. Stage files by name. Never use bare `git stash`. Commit messages carry no attribution.

## the tests to run

`uv run pytest tests/cli/test_cli_failure_surfacing.py tests/kernel/test_kernel_failure_frames_367.py tests/kernel/test_resume.py tests/language/test_language_producer_310.py tests/session/test_fragment_source_failure_handling.py tests/session/test_interrupt_e2e.py tests/session/test_mcp_channel_284.py tests/session/test_settings_change_characterization_361.py -q`. Nothing else.

## the rules

- Write no comments of your own; docstrings that state what a public function does are allowed where the card asks for them.
- If the commit hook refuses a commit, fix the cause.

## artifact contract

The eight callers pass with no fixture rewritten: `git status` shows no change under `tests/fixtures/` after the run; `test_planted_change_to_a_failure_frame_is_caught` still passes. `grep -rn _characterization_361 tests src` prints nothing.

## signal report

In your final message: each commit's hash, and each command's exit code and count.

## close

Closed 2026-12-11. Commit `75139b3b`: `normalize` and `pin_frames` in `substrate.testing`; `tests/_characterization_361.py` deleted; eight callers pass (50) with no fixture rewritten. Beyond the card, accepted: `pyproject.toml` puts `substrate.testing` in its own layer above `record`, since the pin reads the record's divergences; `lint-imports` keeps both contracts.
