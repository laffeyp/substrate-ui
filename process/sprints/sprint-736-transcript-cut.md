# Sprint 736 — one rule for cutting the transcript

```yaml
---
id: 736
status: pending
phase: context window
pass_kind: behavior
plan: process/planning/2026-12-30-context-and-history/PLAN-2026-12-30-context-window-r1.md
---
```

## scope

Plan card D and items 1, 3, 6 and 7. Substrate cuts the oldest part of the transcript until it fits in `context_window - max_output_tokens`.

- `topologies/session/prompt_assembly/history_window.py`: the limit is `context_window - max_output_tokens - head` (`transcript_limit`); `_room_for_history`, `plan_window` and `plan_history` become `transcript_limit` and `cut_transcript`. Clearing old tool outputs before dropping turns stays; the clear down to half the room (`budget // 2`) goes.
- `driver_headroom_frac` is removed from `SessionConfig` and every caller.
- `HistoryState.window` is removed (`views/projections.py`); `triggers/inputs.py` uses `facts.config.context_window` only.
- One correction for Substrate's own token count: the provider's reported prompt tokens over Substrate's count of the same prompt, from the last reply, 1.0 before the first; `history_scale` loses its three branches. Keep the clamp only if the standard or a test shows a reason in the code's own terms.
- The module description of `history_window.py` states the rule in the plan's words.

## prerequisites

- 735.

## context_files

- `../sdd-kit-3/AGENTS.md`; `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/standards/python-form.md`; `process/planning/2026-12-30-context-and-history/PLAN-2026-12-30-context-window-r1.md`; `topologies/session/prompt_assembly/history_window.py`, `topologies/session/triggers/inputs.py`, `topologies/session/views/projections.py`, `topologies/session/configuration.py`; the tests under `tests/topologies/session/prompt_assembly/`.

## tests

- Red first: on a 1,000,000 window with 128,000 `max_output_tokens`, a transcript of 850,000 tokens is sent whole and one of 900,000 is cut to at most 872,000 less the head; the current turn always stays; old tool outputs are cleared before any turn is dropped.

## observation contract

- A recorded session replayed through the cut shows `TranscriptCompacted` only when the transcript passes `context_window - max_output_tokens`.

## done criteria

The transcript is cut by the one rule, and nothing else in the code decides where.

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
