# Sprint 733 — the model-list code brought to the Python standard

```yaml
---
id: 733
status: pending
phase: model lists from providers
pass_kind: refactor
plan: process/planning/2026-12-25-model-lists-from-providers/PLAN-2026-12-29-model-lists-from-providers-r4.md (no requirement changes)
---
```

## scope

Cards 726 to 730 were built without the workspace's Python standard, `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/standards/python-form.md`. A supervisor's reading of the code they added found six faults against its rules. This card fixes them and changes no behavior: every test that passes today passes after, and no test's assertion changes except where a fault below names it.

1. **Rule 19, a failure keeps its cause.** `parse_codex_models`, `_grok_session_new`, `parse_grok_models`, `_claude_initialize` and `parse_claude_models` (`topologies/session/model_drivers/cli_versions.py`) catch msgspec's decode and validation errors and return `None`; `_listed_tree` then records "gave no list of models" and the cause is lost. The parsers raise a `ModelListError` with `raise … from error` (and for an answer that decodes but lists no model); `_listed_tree` catches `ModelListError` and records the command and the error's text as the unread reason. A line-by-line search for the one reply line among other lines stays as it is; only the case where no line is the reply raises.
2. **Rule 6, errors live in the errors module.** `ModelListError` is defined in `topologies/session/exceptions.py`, beside the session's other errors, its name ending in `Error`.
3. **Rules 11 and 12, one decision in one place.** The decision that each listed model is one picker family with one pin (the supervisor's ruling of 2026-12-29 in card 726) is written out three times, once per parser. It moves into one function that takes each model's id, the program's name for it, and its pin flag, and the three parsers call it.
4. **Rule 16, a fixed set of choices is an Enum, and a fact has one home.** `VersionTree.source` is a bare string with two values, `"live"` and `"unread"`, and `unread` holds the same fact again. `source` becomes an `Enum` (`ListSource.LIVE`, `ListSource.UNREAD`) and the reason stays in `unread`; tests that compared `source` to a string compare it to the Enum. Check what the window reads first (`src/renderer/controller/catalog/catalog_wire.ts`): if it reads `source`, the wire value stays the same string.
5. **Rule 14, a function does one job.** `OllamaProbe.reasoning` (`ollama_probe.py`) answers two questions: an Ollama model's levels, and a CLI driver's picked model's levels and default. The second moves to `VersionTree` as a method (rule 15: the tree holds the levels, so it answers for them) returning the picked model's levels and default; `OllamaProbe.reasoning` answers for Ollama models only, and `roster.agent_models` asks the tree for a driver.
6. **Rule 18, logic apart from the outside world.** With 5 done, `ollama_probe.py` no longer imports `cli_versions`.

Verifiable property: the six faults above are gone (each checked by reading the code and by the tests below), and every model-driver, roster, renderer and gate test that passed before passes after.

## prerequisites

- 730 (closed).

## context_files

- `../sdd-kit-3/AGENTS.md`, in full.
- `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/standards/python-form.md`, in full.
- `topologies/session/model_drivers/cli_versions.py`, `ollama_probe.py`, `roster.py`, `driver.py`; `topologies/session/exceptions.py`; `tests/topologies/session/model_drivers/test_list_parsers.py`, `test_grok_driver.py`, `test_roster_reasoning_levels.py`, `test_models_route.py`, `test_roster_discovery.py`; `src/renderer/controller/catalog/catalog_wire.ts`.

## signal contract

### Emits

- Existing tags at the same points; no new tag.

### Invariants

- Behavior unchanged; no model, level or window typed in code.

## artifact contract

### Files created or modified

- The files in context_files that the six fixes touch.

## tests

- Red first for fault 1: a test that a list which does not decode gives an unread tree whose reason holds the decode error's text (today it says only "gave no list of models"). Red first for fault 5: a test that `VersionTree`'s new method gives a picked Codex model's levels and default from the recorded fixture. The other faults are covered by the existing tests, unchanged except for the `source` comparisons of fault 4.

## observation contract

- A live probe of the installed claude, codex and grok gives the same models, defaults and levels as before the card.

## builder rules

- Read `../sdd-kit-3/AGENTS.md` in full first, then this card, then every file in `context_files` whole.
- Read `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/standards/python-form.md` in full before writing code. Python follows its rules; rules 11 to 21 are graded by the supervisor by reading the code, so the report says, for each of those rules a change touched, how the change holds to it.
- Tests first: write the red tests named above, run them, and show them failing before any code changes; then the code; then every test in the files named passes.
- No `@dataclass`; no comments in code except the one description at the top of a file; no model list, model name, reasoning level or context window typed by hand in code.
- Do not use `git stash` (the stash stack is shared with other sessions).
- Before reporting, run `uvx pre-commit run --files <every file created or changed>`: exit 0. These are the repository's commit checks (eslint, prettier, ruff, import layers, abbreviated names, the gate index, dead code and the rest); the supervisor's commit runs them and a failure sends the card back.
- Also run `uv run --project . python -m pytest tests/topologies/session/model_drivers tests/backend/drivers -q -p no:cacheprovider`, `uv run --project . mypy topologies backend`, `npx tsc --noEmit -p .`, `npm run test:unit`.
- Commit nothing and push nothing; do not write to BLACKBOARD.md. Report each file changed, each command with its exit code and the tail of its output (the red run included), and every decision the card left open.

## done criteria

The model-list code meets the Python standard's rules 6, 11, 12, 14, 15, 16, 18 and 19, with its behavior unchanged.
