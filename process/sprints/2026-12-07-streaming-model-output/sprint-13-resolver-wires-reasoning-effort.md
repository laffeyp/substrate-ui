---
id: 13
status: pending
phase: 4
pass_kind: functional
repo: substrate-ui
---

## scope

Wire the reasoning level from a session's `driver_params` to every driver, in the daemon's resolver. The kernel carries `reasoning_effort` (sprint-09) and the Ollama responder honours it (sprint-10), but `_daemon_driver_resolver` in `server.py` does not pass it, so no live turn sets a level yet. This sprint passes it, per driver, from the verified flags (BLACKBOARD 2026-12-08 agent-resolved; checked against the installed CLIs):

- **Ollama** (the else branch): pass `reasoning_effort=p.get("reasoning_effort")` to `OllamaResponder`. The responder already maps it to the `think` field.
- **claude** (harness): append `["--effort", level]` to the CLI argv for a level; `--effort low|medium|high` is the installed flag (claude 2.1.339).
- **codex** (harness): append `["-c", f"model_reasoning_effort={level}"]` to the argv; codex 0.157.0 takes `-c key=value` config overrides.
- **cursor-agent** (harness): the effort rides inside the `--model` value as a bracket (`name[effort=level]`, cursor 2026.12.04). Rewrite the existing `--model <name>` argument in the command to `--model <name>[effort=level]`. If the command has no `--model` (no version picked), the level cannot be expressed; leave the argv unchanged.
- **`"off"`**: for a CLI, omit the effort flag entirely (the CLI's own default reasoning stands — a uniform hard "off" is not expressible across these CLIs); for Ollama, `ollama_think_field` already sends `think: False`.

The per-driver argv mapping is a pure helper `_effort_argv(name, level, cmd) -> list[str]`; an unknown level (already rejected by the kernel) or an unknown driver returns the command unchanged. The kernel validates the level's shape; the provider judges whether its model supports it (an unsupported level is the CLI's error, not the resolver's to pre-empt).

Done when: a session with `driver_params["reasoning_effort"]` set builds an Ollama responder carrying the level and a CLI responder whose argv carries the driver's effort form (claude `--effort <level>`, codex `-c model_reasoning_effort=<level>`, cursor `--model <name>[effort=<level>]`); `"off"` omits the CLI flag; a cursor command with no `--model` is unchanged; `_effort_argv` is unit-tested per driver; and the substrate-ui `test:py` (the resolver/driver-params tests) plus `npm run typecheck` are clean.

## prerequisites

- sprint-09 (kernel accepts `reasoning_effort`, substrate `4128e45d`), sprint-10 (OllamaResponder honours it, substrate `360145aa`).

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `WORKING_AGREEMENT.md` — build commands; `test:py` runs `pytest tests/` under the substrate env.
- `server.py` — `_daemon_driver_resolver` (line ~454): the CLI branch builds `CliResponder(cli_cmd + mcp_flags, ...)` (~513); the else branch builds `OllamaResponder(..., think=..., max_tokens=..., num_ctx=..., timeout=...)` (~554). `KNOWN_CLI_ADAPTERS` (~1328) holds each driver's `command` and version `flag`s (claude `["claude","-p"]` + `--model`; codex `["codex","exec",...]` + `-m`; cursor `["cursor-agent","-p","--trust",...]` + `--model`). `_cli_command` assembles the argv including the version flag.
- `tests/test_server_session_driver_params.py` — the resolver/driver_params test home; extend it or add a sibling.
- `tests/test_cli_adapter_discovery_133.py` — the probe-mock pattern: `monkeypatch.setattr("shutil.which", lambda cmd: f"/bin/{cmd}")`, `_probe_cli_versions` stubbed, `OLLAMA_BASE_URL` at `http://127.0.0.1:9` so the Ollama probe falls back without a live server. Use this so the resolver builds responders offline.
- `tests/test_driver_profile_120.py`, `tests/test_harness_drivers_129.py` — how a test reads a built `CliResponder.command` to assert the argv.
- `../substrate/src/substrate/models/models.py` — `OllamaResponder.__init__` takes `reasoning_effort`; `CliResponder` holds its argv in `.command`. Read only; do not change (sprint-10 is committed).

## signal contract

### Emits

- None new. The resolver builds responders; no tag fires or is added.

### Consumes

- `server.py` `_daemon_driver_resolver`, `KNOWN_CLI_ADAPTERS`, `OllamaResponder`, `CliResponder`.

### Invariants

- `_effort_argv(name, level, cmd)` is pure: claude appends `["--effort", level]`; codex appends `["-c", f"model_reasoning_effort={level}"]`; cursor-agent rewrites the `--model` value to `name[effort=level]` (or returns `cmd` unchanged when there is no `--model`); `"off"` returns `cmd` unchanged (no CLI flag); an unknown driver returns `cmd` unchanged.
- The Ollama branch passes `reasoning_effort` straight to `OllamaResponder`; with it unset, the construction is unchanged from today.
- The resolver does not validate the level against the model; the provider judges support.
- No change to the kernel contract, the responders, the vocabulary, or the record.
- The resolver's cache key already folds `driver_params` (via `_params_cache_key`), so a level change lands a fresh responder; confirm `reasoning_effort` is inside `params` and thus the key (no cache-key change needed, but assert it in a test so two levels do not collide in the cache).

## artifact contract

### Files modified

- `server.py` — `_effort_argv` (the pure per-driver mapping); its application to `cli_cmd` in the CLI branch before `CliResponder` is built; `reasoning_effort=p.get("reasoning_effort")` passed in the Ollama branch.

### Files created

- A test (in `tests/test_server_session_driver_params.py` or a sibling) asserting the per-driver argv/knob and the cache behaviour.

### Content assertions

- `_effort_argv("claude", "high", ["claude","-p","--model","claude-opus-5-5"])` ends with `--effort high`.
- `_effort_argv("codex", "medium", [...])` contains `-c` then `model_reasoning_effort=medium`.
- `_effort_argv("cursor-agent", "high", ["cursor-agent","-p","--model","claude-opus-4-8", ...])` yields `--model claude-opus-4-8[effort=high]`.
- `_effort_argv("cursor-agent", "high", [... no --model ...])` returns the command unchanged.
- `_effort_argv(name, "off", cmd)` returns `cmd` unchanged for every CLI.
- The resolver, given `{"reasoning_effort": "high"}`, builds an `OllamaResponder` whose `reasoning_effort` is `"high"` (offline probe fallback), and a `claude` `CliResponder` whose `.command` contains `--effort high`.
- Two resolver calls differing only in `reasoning_effort` return distinct responders (cache key folds it).

### Command exit codes

- `npm run test:py` (the resolver/driver-params tests) returns 0 — or, run the targeted file: `uv run --project ../substrate python -m pytest tests/test_server_session_driver_params.py -q` returns 0.
- `npm run typecheck` returns 0.
- the substrate-ui Python lint/format the repo runs on `server.py` (ruff) returns 0.

## observation contract

### Driving steps

- The pure `_effort_argv` is driven directly by the test. The resolver is driven with a mocked environment (shutil.which, `_probe_cli_versions`, dead `OLLAMA_BASE_URL`) and the built responders inspected (`.command` for CLI, `reasoning_effort` for Ollama). No live model.

### Expected state

- The built responder carries the level in the driver's own form; `"off"` and the no-`--model` cursor case leave the argv unchanged; distinct levels cache distinctly.

## done criteria

The resolver passes `reasoning_effort` to the Ollama responder and builds each CLI's effort form in the argv, `"off"` and the cursor-no-model edge handled, `_effort_argv` unit-tested per driver, the resolver test and typecheck green.

## notes

- **Zero comments, zero new docstrings** in the code beyond what `server.py` already carries; `_effort_argv` may carry one short docstring if the method genuinely needs it, but prefer a self-evident name and no narration. No inline `#` narration. Grep your diff and remove any you added. Leave existing comments unchanged.
- Scope guard: the resolver wiring only. Do NOT build the `/think` slash command (next sprint), do NOT change the kernel contract or the responders, do NOT add a new driver_params key.
- Verified flags (do not re-derive from memory; these were checked against the installed CLIs, BLACKBOARD 2026-12-08): claude `--effort <level>`; codex `-c model_reasoning_effort=<level>`; cursor-agent model bracket `name[effort=<level>]`; Ollama via the responder's `think` field.
- The status-literal gate bans `==`/`===` against the status words in quotes; `"off"` and the level tokens are not among them, so a direct `== "off"` is fine.
- Run the targeted resolver pytest, not the full `test:py` suite if it is slow, and `typecheck`; report each exit code. Do not run the Electron gates.

## self-review checklist

- [ ] Scope names one verifiable property: the resolver carries the level to each driver in its own form.
- [ ] `context_files` names the resolver, the adapters, the probe-mock test pattern, and the argv-assert pattern.
- [ ] Emits honest (none).
- [ ] Artifact contract gradable; the per-driver `_effort_argv` cases and the resolver build are concrete.
- [ ] Observation contract present; the resolver is driven offline and the responders inspected.
- [ ] Scope held to the resolver; `/think` and the reasoning-level e2e are later.
