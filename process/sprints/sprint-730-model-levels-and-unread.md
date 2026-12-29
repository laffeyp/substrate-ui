# Sprint 730 — Each model's reasoning levels from its provider; an unread list shows why

```yaml
---
id: 730
status: pending
phase: model lists from providers
pass_kind: functional
plan: process/planning/2026-12-25-model-lists-from-providers/PLAN-2026-12-29-model-lists-from-providers-r4.md (serves ML5, ML6)
---
```

## scope

`OllamaProbe.reasoning` (`ollama_probe.py`) returns, for a CLI driver, the levels of the picked model from the driver's `VersionTree.reasoning` (card 726's field), not a typed tuple. Grok Build marks each model's default effort (`reasoningEfforts`, card 727's fixture `tests/fixtures/model_lists/grok-session-new-2026-12-29.json`) and Codex gives `default_reasoning_level`; `VersionTree` gains the default effort per model and `/think` shows it lit (found in card 727: the tree had no field for it). `roster.agent_models` keeps a driver whose tree has `unread` set, so the picker shows the provider with no models and the reason (ML6): `cli_versions` in the answer carries the tree with its `unread`. In the window, `/think` (`src/renderer/controller/input/slash_commands.ts`) offers the picked model's levels, and the model picker shows a provider with no models and its `unread` text.

Verifiable property: the tests below, red before and green after.

## prerequisites

- 729 (closed).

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

Python tests: a Codex model's levels are those of its list entry; a tree with `unread` is kept by `agent_models`. A renderer spec: `/think` offers the picked model's levels. An Electron gate (modelled on `harness/shakeout/cli_login_on_refusal.ts`, with a stand-in `codex` whose `debug models` prints a fixture and a stand-in that fails to list) shows the listed models in the picker in the fixture's order and the unread provider with its reason.

## observation contract

- The supervisor opens the app from the branch after the card and checks the picker against the program's own answer at that moment.

## builder rules

- Read `../sdd-kit-3/AGENTS.md` in full first, then this card, then every file in `context_files` whole.
- Tests first: write the tests this card names, run them, and show each one failing (red) before any code changes; then the code; then every test in the files named passes (green).
- The repository's rules: no `@dataclass` (msgspec `Struct` or a plain class); no comments in code except the one description at the top of a file; no model list, model name, reasoning level or context window typed by hand in code (recorded fixtures in tests are evidence, not code).
- Commit nothing and push nothing; the supervisor grades and commits. Leave the work in the working tree and report: each file changed, each command run with its exit code and the tail of its output, and anything the card did not settle.
- Ask nothing; where the card is silent, decide on the grounds in `AGENTS.md` (resolve-and-record) and report the decision.

## command exit codes

- `uv run --project . python -m pytest <the test files this card names> -q`: 0.
- `uv run --project . ruff check <changed python files>` and `uv run --project . ruff format --check <changed python files>`: 0.
- `uv run --project . mypy topologies backend`: 0.

## done criteria

The requirements this card serves hold, each with a test that was red before the change.
