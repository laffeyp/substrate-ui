# Merge plan: `main` into `modular-refactor`

*2026-12-09, round 1. The Architect's direction of 2026-12-09: "we need to integrate main in correctly and then move on". The 2026-12-06 user entry: a merge of `main` is planned, not done ad hoc.*

## Why

CI checks out the kernel's `main`. Since the refactor branched (substrate-ui `96cf6faa`, kernel `b3296a3c`), the kernel's `main` gained 10 commits (streamed replies, a `reasoning_effort` driver parameter) and substrate-ui's `main` 72 (the reasoning level end to end, streamed segments in the window). The kernel's new envelope kinds make `web/vm/envelope_kinds.gen.ts` stale against it, so `test_envelope_kinds_generated_096.py` and the `gen-kinds` hook fail on the branch (CI run 48412980665). The plan's rule is that a card starts from a green CI run on the branch, so the route batch waits on this merge.

## What the trial merge showed

A trial merge of `origin/main` (`01d2f4c7`) into the branch at `e8a7bd08`, in a scratch worktree, conflicts in two files and merges 55 cleanly:

- `BLACKBOARD.md`: both sides appended entries after the merge base. Resolution: the base, then `main`'s 30 appended lines, then the branch's entries, so each side's entries keep their order and nothing is dropped; a `surfaced` entry after them names the merge.
- `server.py`: `main` changed code that has since moved to `daemon/`. Resolution: the branch's `server.py`, plus `main`'s one change to code still there (the `App` field), and each other change made in the module that now holds its code.

## Where each of `main`'s `server.py` changes goes

| `main`'s change | Its home on the branch | Name, by the plan's rule 4 |
|---|---|---|
| `App.model_reasoning_cache: dict[str, dict[str, Any]]` | `server.py`, `App` | unchanged (a field) |
| `REASONING_EFFORT` read from `params` and `_effort_argv` applied to the CLI argv; `reasoning_effort=` passed to the Ollama responder | `daemon/drivers/resolver.py`, `daemon_driver_resolver` | the call goes through `cli_versions.effort_argv` |
| `"reasoning_levels"` in the `claude`, `codex` and `cursor-agent` entries | `daemon/drivers/cli_adapters.py`, `KNOWN_CLI_ADAPTERS` | unchanged |
| `_ollama_show`, `_thinking_to_levels`, `_model_reasoning`, after `_model_supports_thinking` | `daemon/drivers/resolver.py`, after `_model_supports_thinking` | `_model_reasoning` becomes `model_reasoning` (the roster calls it); the other two keep the underscore |
| `_effort_argv`, after `_cli_command` | `daemon/drivers/cli_versions.py`, after `cli_command` | `effort_argv` (the resolver calls it) |
| the `reasoning_levels` map and its key in the roster's answer | `daemon/drivers/roster.py`, `agent_models` | calls `resolver.model_reasoning(app, name)` |

## `main`'s tests that reach moved names through `server`

- `tests/test_e2e_cli_reasoning_in_argv.py`: `server._cli_command`, `server._daemon_driver_resolver`, `server.KNOWN_CLI_ADAPTERS` → `cli_versions.cli_command`, `resolver.daemon_driver_resolver`, `cli_adapters.KNOWN_CLI_ADAPTERS`.
- `tests/test_e2e_ollama_reasoning_in_request.py`: `server._daemon_driver_resolver` → `resolver.daemon_driver_resolver`.
- `tests/test_roster_reasoning_levels_17.py`: `server._agent_models`, `server._model_reasoning`, `server._thinking_to_levels` → `roster.agent_models`, `resolver.model_reasoning`, `resolver._thinking_to_levels`; the patches of `server._ollama_show` and `server._probe_cli_versions` → `resolver._ollama_show` (called inside `resolver`) and `cli_versions.probe_cli_versions` (the roster calls it through `cli_versions`).
- `tests/test_server_session_driver_params.py`: `server._daemon_driver_resolver`, `server._effort_argv` → `resolver.daemon_driver_resolver`, `cli_versions.effort_argv`; the patch of `server._model_supports_thinking` → `resolver._model_supports_thinking`.

`server.App` stays.

## Order

1. The kernel: its worktree branch `modular-refactor` has no commits of its own, so it fast-forwards to the kernel's `origin/main` (`7bc985ca`) and is pushed. If `uv.lock` changed, the environment syncs.
2. substrate-ui: one merge commit of `origin/main` into `modular-refactor`, carrying the two resolutions, the five module edits and the four tests' targets, so the merge commit itself passes every check. Pushed.
3. Checks, before the push: `npm run build`, ruff, `ruff format --check`, mypy, `lint-imports`, the complexity, dead-code and comment-path checks, `npm run signals`, `npm run test:py` (619 test names at `e8a7bd08` plus `main`'s new tests, all passing), and `pytest --collect-only` compared with the branch's list plus `main`'s added tests. Then CI green on the merge commit.
4. Gates that drive what `main` added: `model_down_drills.ts`, `model_chip_indicator.ts`, `slash_menu.ts`, `controls_mid_session.ts`, and the gates `main`'s commits name for streamed segments and the reasoning level, each alone.
5. Records: the hand-author log row for the merge (it is hand-authored work, hard rule 10), a `built` entry, and the canonical home registry rows for `resolver.py`, `cli_versions.py` and `roster.py` naming the new interface names.

Then sprint 23, the session-work routes (its card, written as sprint 22, renumbered), starts from the green merge.
