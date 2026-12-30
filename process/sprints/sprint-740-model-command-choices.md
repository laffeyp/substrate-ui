# Sprint 740 — `/model` offers every model the picker shows, and a pick sets provider and model

```yaml
---
id: 740
status: pending
phase: base before delegation
pass_kind: behavior
---
```

## scope

The Architect, 2026-12-30: "/model … should suggest all models that you could change to. When you start typing it, it should autocomplete … so that you don't have to remember the exact string"; "the same model could be offered through different providers".

Today `/model` (`src/renderer/controller/input/slash_commands.ts`) has no `choices`, so it offers nothing; mid-session it sends only `{driver}` (`manifest_edit.ts` `setDriver`, `PATCH /api/session/<id>`), so a command-line provider's model cannot change. At session open the picked model travels as `driver_params.driver_version` (`attach.ts`).

1. `/model` gains `choices`: one entry per model the picker lists, in the picker's order, written `<provider> <model id>` for a command-line provider (`claude claude-opus-5-6`, `codex gpt-6.3-astra`, `grok grok-4.7`, from `snapshot.cliVersions`) and `<model name>` for an Ollama model (from the same Ollama list the picker reads). The same model offered by two providers is two entries, each named by its provider. The completion that already serves `/think` and `/tone` shows them as the user types.
2. Running `/model <provider> <model id>` mid-session sends `PATCH {driver: <provider>, driver_params: {…current, driver_version: <model id>}}`; `/model <ollama model>` sends `{driver: <name>}` as today. Before a session opens it sets the same two things through `pickDriver` and `pickDriverVersion`.
3. The server: `routes_edit.py` accepts `driver_params.driver_version` with a `driver` change, and the manifest keeps it, so the next turn runs that model (the next turn builds its topology from the manifest).
4. A name that matches no entry is refused with `model not changed: <name> is not in the model list`, and the list is not sent.

## context_files

- `../sdd-kit-3/AGENTS.md`; `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/standards/python-form.md`; `src/renderer/controller/input/slash_commands.ts`, `manifest_edit.ts`; `src/renderer/controller/attach.ts`; `src/renderer/controller/run_record/session_form.ts`; `src/renderer/controller/binding/pane_registry.ts`; `backend/sessions/routes_edit.py`; the code that renders slash completion (find it with `git grep -n "choices" src/renderer`); `harness/shakeout/controls_mid_session.ts`, `harness/gate_index/window_gates.ts`.

## tests

- Red first, specs: `/model` lists `claude claude-opus-5-6` and an Ollama name from a snapshot; typing `/model cl` narrows to the claude entries; `/model claude claude-sonnet-5-6` mid-session sends the PATCH body above; an unknown name sends nothing.
- Red first, Python: a PATCH with `driver` and `driver_params.driver_version` stores both, and the next session topology runs `--model <that id>`.

## observation contract

- New gate `harness/shakeout/model_command_choices.ts`, built the way `harness/shakeout/controls_mid_session.ts` is, registered beside it. In the built app on the live roster: type `/model ` and read the offered entries (every provider the picker lists appears); open a session on the first claude entry, send a message, run `/model` with the second claude entry, send a message, and read from the record that the second turn's command carries that model id. Red on HEAD first, then green.

## builder rules

- Read `../sdd-kit-3/AGENTS.md` in full first, then this card, then every file in `context_files` whole; read the Python standard in full before writing Python.
- Tests first, shown red; then the code; only the tests for what the card changes (never the whole suite); mypy on changed Python; `npx tsc --noEmit -p .` and `-p harness`; the changed spec files; stage new files, then `uvx pre-commit run --files <changed files>`.
- No model name typed in code or gate; the entries come from the lists.
- Do not use `git stash`; do not stop or start Ollama or any app other than the gate's own build. Commit nothing; do not write BLACKBOARD.md. Report each file changed, each command with its exit code and output tail (red runs included), and anything the card left undecided.

## done criteria

Typing `/model` offers every model the picker shows, named by provider, and a pick changes the provider and the model from the next message.
