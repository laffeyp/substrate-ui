---
id: 20
status: pending
phase: 5
pass_kind: functional
repo: substrate-ui
---

## scope

Observe the reasoning level actually leaving for each harness CLI: set it through the resolver, spawn the real subprocess, and read the level out of the argv the process received. For a CLI the "provider call" is the spawn — the flag is how the level reaches claude/codex/cursor — so the observation is the spawned argv, captured from the process itself, not from the responder's `.command` field.

The test provides a fake executable that writes its full argv to a file and prints a minimal valid harness stream for the format under test (so `CliResponder.respond` completes). It monkeypatches `server._cli_command` to return that fake as the command (keeping the profile's base args, including a `--model <name>` for the cursor case so the bracket rewrite lands), resolves each CLI driver with `driver_params = {"reasoning_effort": "high"}` through `server._daemon_driver_resolver` (so the resolver's `_effort_argv` applies), and awaits `respond`. It then reads the argv file and asserts the flag is present and correct:

- **claude** → `--effort high` in the argv.
- **codex** → `-c` followed by `model_reasoning_effort=high`.
- **cursor-agent** → a `--model` value ending `[effort=high]`.
- **"off"** (any CLI) → no effort flag in the argv.

This exercises driver_params → resolver (`_effort_argv`) → `CliResponder.respond` → the real spawn, and reads the level from the process's own argv.

Done when: a test spawns each fake CLI through the resolver with a level set and asserts the recorded argv carries that driver's effort form (and none for `"off"`); it runs with no real CLI installed (the fake stands in); and the substrate-ui `test:py` for it plus `npm run typecheck` are clean.

## prerequisites

- sprint-13 (resolver `_effort_argv`), committed.

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `WORKING_AGREEMENT.md` — `test:py` runs `pytest tests/` under the substrate env.
- `server.py` — `_daemon_driver_resolver` (builds `CliResponder` from `_cli_command(...) + mcp_flags`, then `_effort_argv` rewrites it); `_cli_command` (what to monkeypatch to return the fake); `KNOWN_CLI_ADAPTERS` (each CLI's `stream_format` and base `command`, so the fake prints the right format and the cursor case has a `--model`).
- `../substrate/src/substrate/models/models.py` — `CliResponder.respond`/`arespond` (~655): it spawns `command` + the prompt on stdin and parses stdout per `stream_format`. Read how it launches (async subprocess) and what it needs on stdout to complete.
- `../substrate/src/substrate/models/harness_streams.py` — the parsers (`ClaudeStreamParser` stream-json, `CodexJsonParser` json, `CursorStreamParser` cursor-stream-json) and `StreamReply`/`final_text`; read the MINIMAL stream each parser accepts to produce a final reply, so the fake prints just that.
- `tests/test_harness_drivers_129.py`, `tests/test_cli_responder_cancel_102.py`, `tests/test_cli_prompt_on_stdin.py` — existing CliResponder tests; check for an existing fake-CLI helper or spawn pattern to reuse before writing one.

## signal contract

### Emits
- None. The test observes a spawn; no tag.

### Consumes
- `server._daemon_driver_resolver`, `server._cli_command` (monkeypatched), `CliResponder.respond`, a fake executable.

### Invariants
- The level reaches each CLI in the real spawned argv: claude `--effort high`; codex `-c model_reasoning_effort=high`; cursor `--model <name>[effort=high]`.
- `"off"` yields no effort flag in the argv.
- The level is set through `driver_params` and the resolver's `_effort_argv`, and read from the process's recorded argv — not from `CliResponder.command`.
- No real CLI is spawned; the fake executable stands in and emits a valid minimal stream. No product-code change.

## artifact contract

### Files created
- `tests/test_e2e_cli_reasoning_in_argv.py` (substrate-ui `tests/`) — the fake executable (written to a tmp path, `chmod +x`, or invoked via the interpreter), the monkeypatch, and the per-CLI cases.

### Content assertions
- claude: the recorded argv contains `--effort` immediately followed by `high`.
- codex: it contains `-c` immediately followed by `model_reasoning_effort=high`.
- cursor-agent: it contains a `--model` whose value ends with `[effort=high]`.
- `"off"`: the recorded argv contains no `--effort`, no `model_reasoning_effort=`, and no `[effort=` bracket.
- Each case recorded exactly one spawn and `respond` returned a reply (the fake's stream parsed).

### Command exit codes
- `uv run --project ../substrate python -m pytest tests/test_e2e_cli_reasoning_in_argv.py -q` returns 0.
- `npm run typecheck` returns 0.
- `uv run --project ../substrate --extra dev ruff check tests/test_e2e_cli_reasoning_in_argv.py` returns 0.

## observation contract

### Driving steps
- For each CLI: write the fake executable (it records `sys.argv` to a per-case file and prints the format's minimal stream); monkeypatch `_cli_command` to return `[fake, ...base-args]` (with `--model <name>` for cursor); resolve with `{"reasoning_effort": "high"}` (and a second with `"off"`); await `respond(ModelRequest(...))`; read the argv file.

### Expected state
- The recorded argv carries the driver's effort form for `"high"` and none for `"off"`; one spawn per case; `respond` completed.

## done criteria
A test spawns each fake CLI through the resolver with a reasoning level and asserts the real argv carries that driver's effort flag (none for off), no real CLI needed, the test and typecheck clean.

## notes
- **Zero comments, zero new docstrings** beyond a one-line module docstring only if the sibling test files carry one (prefer none). The fake executable's source is code, not narration — keep it minimal and comment-free. `# noqa` only if a rule strictly requires it.
- Scope guard: the CLI argv observation only. Do NOT touch the Ollama leg (sprint-19) or product code.
- The fake must print the stream matching each driver's `stream_format` from `KNOWN_CLI_ADAPTERS` (claude and cursor are stream-json variants, codex is json). Read `harness_streams.py` for the minimal lines each parser needs to yield a final reply; print exactly those, then exit 0.
- Monkeypatch `_cli_command`, not `CliResponder` — the resolver's `_effort_argv` application is part of the chain under test. Keep `mcp_flags` out of the way (they append after `_effort_argv`; a `--model` in the base args stays the single one for the cursor rewrite).
- Run the targeted pytest, typecheck, and ruff; not the full suite, not the Electron gates.

## self-review checklist
- [ ] Scope: the real spawned argv carries each CLI's effort form, driven from driver_params through the resolver.
- [ ] `context_files` names the resolver, `_cli_command`, `respond`, and the stream parsers.
- [ ] Emits honest (none).
- [ ] Artifact gradable; the per-CLI argv assertions and the off case are concrete.
- [ ] Observation present (fake executable; no real CLI).
- [ ] Scope held to the CLI leg.
