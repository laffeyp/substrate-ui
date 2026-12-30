# Sprint 737 — Ollama sent its context window and the reply limit

```yaml
---
id: 737
status: pending
phase: context window
pass_kind: behavior
plan: process/planning/2026-12-30-context-and-history/PLAN-2026-12-30-context-window-r1.md
---
```

## scope

Plan card E and items 4 and 5. Two repositories: substrate-ui and `../substrate`.

- substrate-ui `topologies/session/model_drivers/responders.py`: every Ollama request is sent `num_ctx = context_window` and `num_predict = max_output_tokens`; `_MOST_CONTEXT_TOKENS`, `_CONTEXT_TOKENS_NOT_REPORTED` and `_context_tokens_to_ask_for` go.
- substrate `src/substrate_language_models/ollama/responder.py`: the constructor takes `context_window` and `max_output_tokens`, no default; the `num_ctx: int = 32768` default and the line that sets the reply limit to `num_ctx` go. `num_ctx` and `num_predict` are named only where the request is built. Commit in substrate with `git -c core.hooksPath=.githooks` is the supervisor's; the builder commits nothing.

- substrate `src/substrate_tools/record_tools.py`: the keyword `driver_context_tokens` of `make_inspect_record` and `cap_tokens` becomes `context_window`, with every caller in both repositories (`git grep -n driver_context_tokens` in each).

## prerequisites

- 735.

## context_files

- `../sdd-kit-3/AGENTS.md`; `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/standards/python-form.md`; `process/planning/2026-12-30-context-and-history/PLAN-2026-12-30-context-window-r1.md`; `topologies/session/model_drivers/responders.py`; `../substrate/src/substrate_language_models/ollama/responder.py`, `introspection.py`; their tests.

## tests

- Red first: an Ollama model reporting 2,097,152 is sent `num_ctx` 2,097,152 and `num_predict` 128,000; one reporting 8,192 is sent `num_ctx` 8,192 and `num_predict` 4,096.

## observation contract

- A session on an installed Ollama model sends the `num_ctx` its `/api/show` reports (read from the request the responder builds).

## done criteria

No typed number stands for an Ollama model's context or reply limit.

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
