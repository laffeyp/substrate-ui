# Sprint 735 — the context window and the reply limit read when a session opens

```yaml
---
id: 735
status: pending
phase: context window
pass_kind: behavior
plan: process/planning/2026-12-30-context-and-history/PLAN-2026-12-30-context-window-r1.md
---
```

## scope

Plan card B and the plan's "Settled from the lookups". Fixes the fault of `5c0c1669`: a Claude session is planned against 100,000.

- One function, `read_context_window`, replaces `resolve_driver_context` and `resolve_cli_context` (`topologies/session/model_drivers/context_window.py`). It gives the session's `context_window`, `max_output_tokens` and `context_window_source`, once, when the session opens:
  - Codex: the picked model's `max_context_window` from its list (`VersionTree.window_of`).
  - Grok Build: the picked model's `contextWindow` from its `session/new` list (`VersionTree.window_of`).
  - Claude: `Driver` gains `window_input: bytes = b""`; `CLAUDE` sets it to `b"/context"`. `read_context_window` runs the session's own command (`[*driver.command, *driver.isolation_flags, *pin.flag]`, as `CliVersions.command` builds it) with `window_input` on standard input, timeout `_LIST_TIMEOUT_S`, the same way `_listed_tree` runs a list. It reads the window from the line `**Tokens:** 18.3k / 1m (2%)` with the regular expression `\*\*Tokens:\*\* \S+ / ([0-9.]+)([km])`: `k` multiplies by 1,000 and `m` by 1,000,000, so `1m` is 1,000,000 and `200k` is 200,000. The fixtures `tests/fixtures/model_lists/claude-context-opus-5-6-2026-12-29.txt` (1m) and `claude-context-haiku-4-5-2026-12-29.txt` (200k) are the program's recorded answers; the tests read them.
  - Ollama: `context_length` from `/api/show` (the existing `ModelIntrospection.context_tokens`).
  - The user's `[driver.<name>].context_tokens` in `~/.substrate/config.toml`, where smaller, wins.
  - The deterministic stand-in used in tests keeps its own 4,096.
  - `max_output_tokens` is 128,000, never more than half the `context_window`.
- Removed: `DEFAULT_CLI_CONTEXT_TOKENS`, the read of Codex's own `config.toml`, `DriverContextCache`, and the `ContextSource` values that no longer occur. `ContextSource` keeps `listed`, `reported`, `user_setting`, `fixed`.
- A window that cannot be read stops the session from opening, with the reason (the command and its error), as an unread model list shows its reason.
- `SessionConfig` and `SessionStarted` gain `max_output_tokens`.

## prerequisites

- 734.

## context_files

- `../sdd-kit-3/AGENTS.md`; `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/standards/python-form.md`; `process/planning/2026-12-30-context-and-history/PLAN-2026-12-30-context-window-r1.md`; `topologies/session/model_drivers/context_window.py`, `cli_versions.py`, `driver.py`, `cli_catalog.py`, `responders.py`; `topologies/session/configuration.py`, `events.py`; `topologies/session/session_management/session_creation/from_manifest.py`; `topologies/session/build_and_review_runs/start.py`; `tests/topologies/session/model_drivers/test_context_window.py`; the fixtures named above.

## tests

- Red first: a Claude session on `claude-opus-5-6` reads `context_window` 1,000,000 from the recorded `/context` fixture; a Codex model reads its fixture's `max_context_window`; a grok-4.7 session reads 500,000; `max_output_tokens` is 128,000 on a 1,000,000 window and 4,096 on an 8,192 window; a user setting of 200,000 wins over 1,000,000; an unreadable window gives the reason and no session.

## observation contract

- In the app built from the branch, a new session on each installed provider records on `SessionStarted` the window its provider reports, and `max_output_tokens`.

## done criteria

No number in the code stands for a model's context window; every session's `context_window` is its provider's.

## builder rules

- Read `../sdd-kit-3/AGENTS.md` in full first, then this card, then the plan `process/planning/2026-12-30-context-and-history/PLAN-2026-12-30-context-window-r1.md` in full, then every file in `context_files` whole.
- Read `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/standards/python-form.md` in full before writing code. Python follows its rules; rules 11 to 21 are graded by the supervisor by reading the code, so the report says, for each of those rules a change touched, how the change holds to it.
- Use only the plan's names: `context_window` (the most tokens the model works with in one call, from the provider), `max_output_tokens` (the most tokens the model writes in one reply), `transcript` (what Substrate sends). Never write "history budget", "headroom", "default window" or any other name for these.
- Tests first: write the red tests named above, run them, and show them failing before any code changes; then the code; then every test in the files named passes.
- No `@dataclass`; no comments in code except the one description at the top of a file; no model list, model name, reasoning level or context window typed by hand in code.
- Do not use `git stash` (the stash stack is shared with other sessions).
- Before reporting, run `uvx pre-commit run --files <every file created or changed>`: exit 0.
- Run only the tests for what the card changes: the red tests and the test files that cover the changed code (find them with `git grep -l` on the changed names). Never run the whole suite; it runs once, when the context-window cards are all done. Run mypy on the changed Python files; run `npx tsc --noEmit -p .` and the affected spec files only if a TypeScript file changed.
- Commit nothing and push nothing; do not write to BLACKBOARD.md. Report each file changed, each command with its exit code and the tail of its output (the red run included), and every decision the card left open.
