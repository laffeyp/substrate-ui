# Sprint 726 — Codex's models, read from `codex debug models`

```yaml
---
id: 726
status: pending
phase: model lists from providers
pass_kind: functional
plan: process/planning/2026-12-25-model-lists-from-providers/PLAN-2026-12-29-model-lists-from-providers-r4.md (serves ML1, ML2, ML5 (data))
---
```

## scope

`codex debug models` prints JSON: `{"models": [...]}`, each model with `slug`, `display_name`, `visibility` (`list` or `hide`), `priority`, `context_window`, `max_context_window`, `default_reasoning_level`, `supported_reasoning_levels` (each an object with `effort`). A recorded answer of 2026-12-29 is `process/planning/2026-12-25-model-lists-from-providers/evidence/codex-debug-models-2026-12-29.json` (11 models, 9 with `visibility: list`).

Add `parse_codex_models(text) -> VersionTree | None` to `topologies/session/model_drivers/cli_versions.py` and register it in `_LIST_PARSERS` under `codex`; set `CODEX.list_command = ("codex", "debug", "models")` in `cli_catalog.py`. Each listed model is one `ModelFamily` with one `ModelPin`: family id and pin id are the model's id, the label is the program's own name for it, the pin's flag runs that model. The tree's `default_family` is the program's default model. This shape is the supervisor's decision of 2026-12-29: no program groups its models, so no grouping rule is invented. Codex's pin flag is `("-m", slug)`. Models with `visibility: hide` are left out (ML2). Order is ascending `priority`; the default is the listed model with the lowest `priority` (ML1). `VersionTree` gains `reasoning: dict[str, tuple[str, ...]]` (each model's `effort` values, in the list's order) and `context_windows: dict[str, int]` (each model's `max_context_window`), both defaulting to empty, filled by this parser (ML5's data; their use is card 730 and 731). Text that is not this JSON returns `None`.

Verifiable property: the tests below, red before and green after.

## prerequisites

- 725 (closed).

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

Copy the evidence file to `tests/fixtures/model_lists/codex-debug-models-2026-12-29.json`. New `tests/topologies/session/model_drivers/test_list_parsers.py`: from the fixture, 9 families in priority order with `gpt-6.3-astra` first and the default; `gpt-reserve` and `codex-auto-review` absent; `gpt-6.3-astra`'s levels end with `persistent`; its window is 872000; text that is not JSON gives `None`. `test_driver_catalog.py` and `test_driver_effort_and_cache.py` still pass.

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
