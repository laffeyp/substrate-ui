# Sprint 727 — Grok Build's models, read from `grok agent stdio`

```yaml
---
id: 727
status: pending
phase: model lists from providers
pass_kind: functional
plan: process/planning/2026-12-25-model-lists-from-providers/PLAN-2026-12-29-model-lists-from-providers-r4.md (serves ML1, ML4 (list))
---
```

## scope

Grok Build lists its models, with each model's context windows and reasoning efforts, in the reply to `session/new` of the Agent Client Protocol: run `grok agent stdio`, write a JSON-RPC `initialize` request and a `session/new` request (one per line), and read the `session/new` result's `models`: `availableModels` (each with `modelId`, `name`, and in `_meta`: `contextWindow`, `contextWindows`, `reasoningEfforts` with the default marked) and `currentModelId`. The plan's section 9 records this as asked on 2026-12-25 (60 models; grok-4.7: `contextWindow` 500000, efforts default `high`).

First record a real reply: run the two requests against the installed `grok` from a scratch folder and save the whole `session/new` result to `tests/fixtures/model_lists/grok-session-new-<date>.json` (strip any email address or home path). `Driver` (in `driver.py`) gains `list_input: bytes = b""`; `_listed_tree` writes `driver.list_input` to the program's input and closes it. Add `parse_grok_models(text) -> VersionTree | None` (the text is the program's whole output; find the `session/new` result in it) to `cli_versions.py`, registered in `_LIST_PARSERS` under `grok`. Each listed model is one `ModelFamily` with one `ModelPin`: family id and pin id are the model's id, the label is the program's own name for it, the pin's flag runs that model. The tree's `default_family` is the program's default model. This shape is the supervisor's decision of 2026-12-29: no program groups its models, so no grouping rule is invented. The pin's flag is `("-m", modelId)`; `default_family` is `currentModelId`; `reasoning` holds each model's efforts and `context_windows` its `contextWindow`. Do not add the `grok` driver itself; card 729 does.

Verifiable property: the tests below, red before and green after.

## prerequisites

- 726 (closed).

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

Tests in `test_list_parsers.py` from the recorded fixture: the models in the reply's order, the reply's current model the default, grok-4.7's window and efforts as recorded; output without a `session/new` result gives `None`. A test that `_listed_tree` writes `list_input` to the program and reads its answer (a stand-in program).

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
