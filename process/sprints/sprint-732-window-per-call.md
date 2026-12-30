# Sprint 732 — Each call is given its provider's context window

```yaml
---
id: 732
status: withdrawn; superseded by process/planning/2026-12-30-context-and-history/PLAN-2026-12-30-context-window-r1.md, 2026-12-30; its stopped edits were discarded
phase: model lists from providers
pass_kind: functional
plan: process/planning/2026-12-25-model-lists-from-providers/PLAN-2026-12-29-model-lists-from-providers-r4.md (serves CW1, CW2, CW3, CW4)
---
```

## scope

Plan r4 requirements CW1 to CW4 and its skeleton rows `cli_versions._window_argv`, `context_window.program_window`, `context_window.resolve_cli_context`, `responders._context_tokens_to_ask_for`: a session's window is the model's largest, or the user's smaller `[driver.<name>].context_tokens` in `~/.substrate/config.toml`; a claude call carries `--autocompact <n>`; a codex call carries `-c model_context_window=<n>` and `-c model_auto_compact_token_limit=<n>`; an Ollama call's `num_ctx` is the `context_length` its `/api/show` reports or the user's smaller setting, with the 262,144 cap and the 32,768 assumption removed; a grok call carries no window (Grok's list offers grok-4.7 256000 and 500000 with 500000 in use, and `grok -p` has no flag to pick one: plan r4 CW4) and `~/.grok/config.toml` is never written. Everything here is per call, in the one-call use; nothing stores session state or writes a provider's config (plan r4, "Rulings"). Claude's window comes from `/context` and Grok's from `/session-info`, each read once when a session opens with no model call (plan r4 section 8 item 5).

Verifiable property: the tests below, red before and green after.

## prerequisites

- 731 (closed).

## context_files

- `../sdd-kit-3/AGENTS.md`, in full.
- `process/planning/2026-12-25-model-lists-from-providers/PLAN-2026-12-29-model-lists-from-providers-r4.md`, in full.
- `topologies/session/model_drivers/cli_versions.py`, `driver.py`, `cli_catalog.py`, `roster.py`, `ollama_probe.py`, `context_window.py`; `backend/drivers/login.py`; the tests under `tests/topologies/session/model_drivers/` this card touches; `WORKING_AGREEMENT.md` (its canonical home registry).

## signal contract

### Emits

- Existing tags at the same points; no new tag.

### Invariants

- No tag outside the vocabulary; no model, level or window typed in code.

## artifact contract

### Files created or modified

- Named in the scope and the tests.

## tests

Tests as plan r4 section 5's last card lists: the claude and codex argv carry the window; an Ollama model reporting 1,000,000 is asked for 1,000,000; a user setting of 200000 wins where smaller; a grok call carries no window and writes no file.

## observation contract

- The supervisor opens the app from the branch after the card and checks the picker against the program's own answer at that moment.

## builder rules

- Read `../sdd-kit-3/AGENTS.md` in full first, then this card, then every file in `context_files` whole.
- Tests first: write the tests this card names, run them, and show each one failing (red) before any code changes; then the code; then every test in the files named passes (green).
- The repository's rules: no `@dataclass` (msgspec `Struct` or a plain class); no comments in code except the one description at the top of a file; no model list, model name, reasoning level or context window typed by hand in code (recorded fixtures in tests are evidence, not code).
- Commit nothing and push nothing; the supervisor grades and commits. Leave the work in the working tree and report: each file changed, each command run with its exit code and the tail of its output, and anything the card did not settle.
- Read `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/standards/python-form.md` in full before writing code. Python follows its rules; rules 11 to 21 (the code inside a file) are graded by the supervisor by reading the code, so the report says, for each of those rules a change touched, how the change holds to it.
- Before reporting, run `uvx pre-commit run --files <every file created or changed>`: exit 0. These are the repository's commit checks (eslint, prettier, ruff, import layers, abbreviated names, the gate index, dead code and the rest); the supervisor's commit runs them and a failure sends the card back.
- Ask nothing; where the card is silent, decide on the grounds in `AGENTS.md` (resolve-and-record) and report the decision.

## command exit codes

- `uv run --project . python -m pytest <the test files this card names> -q`: 0.
- `uv run --project . ruff check <changed python files>` and `uv run --project . ruff format --check <changed python files>`: 0.
- `uv run --project . mypy topologies backend`: 0.

## done criteria

The requirements this card serves hold, each with a test that was red before the change.
