# Sprint 728 — Claude's models, read from the `claude` program's `initialize` reply

```yaml
---
id: 728
status: pending
phase: model lists from providers
pass_kind: functional
plan: process/planning/2026-12-25-model-lists-from-providers/PLAN-2026-12-29-model-lists-from-providers-r4.md (serves ML1, ML3, ML5 (data))
---
```

## scope

`claude -p --input-format stream-json --output-format stream-json --verbose --setting-sources "" --strict-mcp-config`, given the line `{"type":"control_request","request_id":"r1","request":{"subtype":"initialize"}}` and a newline on its input, writes one `control_response` line whose `response.response.models` lists the models: each with `value` (the `--model` argument), `displayName`, `description`, and `supportedEffortLevels` where it has any. The first entry, `default`, is the program's default. A recorded reply of 2026-12-29 is `process/planning/2026-12-25-model-lists-from-providers/evidence/claude-initialize-2026-12-29.jsonl` (15 models).

Set `CLAUDE.list_command` to that argv and `CLAUDE.list_input` to that line (needs card 727's `list_input`). Add `parse_claude_models(text) -> VersionTree | None` to `cli_versions.py`, registered under `claude`. Each listed model is one `ModelFamily` with one `ModelPin`: family id and pin id are the model's id, the label is the program's own name for it, the pin's flag runs that model. The tree's `default_family` is the program's default model. This shape is the supervisor's decision of 2026-12-29: no program groups its models, so no grouping rule is invented. The pin's flag is `("--model", value)` (ML3); the default is the first entry; `reasoning` holds `supportedEffortLevels` (absent: an empty tuple).

Verifiable property: the tests below, red before and green after.

## prerequisites

- 727 (closed).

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

Copy the evidence to `tests/fixtures/model_lists/claude-initialize-2026-12-29.jsonl`. Tests in `test_list_parsers.py`: 15 families in the reply's order, `default` first and the default; `claude-haiku-4-5-20251001` with no levels; a pin's flag is `--model` and the entry's `value`; text with no `control_response` gives `None`.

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
