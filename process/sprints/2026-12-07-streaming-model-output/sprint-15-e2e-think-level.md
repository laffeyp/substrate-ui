---
id: 15
status: pending
phase: 5
pass_kind: functional
repo: substrate-ui
---

## scope

The end-to-end gate for the `/think` reasoning levels (sprint-14): type the command in the real app and assert the session carries the level, through the whole path — input bar, slash router, `setReasoningEffort`, the PATCH, the daemon, the manifest, the snapshot echo. Today `/think` has a controller unit test (`think_switch.spec.ts`) with a fake client; nothing drives it in the launched app.

Steps (deterministic driver, no model needed — the manifest carries `driver_params` for any driver):

- Bind a pane; type `/think high` in the input bar and submit. Assert the snapshot's `reasoningEffort` is `"high"` and `think` is null (the level set, the switch cleared).
- Type `/think off`; assert `think` is false and `reasoningEffort` is null (the switch set, the level cleared) — the single-knob rule, end-to-end.
- Type `/think auto`; assert both are null.
- Type `/think turbo`; assert a refusal row appears and neither field changed (unknown level, no PATCH).
- Read the session's manifest through the daemon API (`daemonOf(win)`) once after `/think high` and assert `driver_params.reasoning_effort === "high"`, so the assertion rests on the server's record, not only the client snapshot.

Done when: the gate drives `/think` in the launched app and asserts the snapshot and the server manifest as above; it passes; it is registered in the `gates:electron` chain; and it is deterministic (no live model).

## prerequisites

- sprint-14 (`/think` carries levels, committed `0202ce2e`); sprint-09/10/13 (the level's kernel/responder/resolver path).

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `WORKING_AGREEMENT.md` — gates under `harness/shakeout/`, register in `package.json`.
- `harness/shakeout/reveal_keys.ts` — the pattern: bind a pane, drive input, read `globalThis.__vm.get(1).snapshot()`; copy the launch/teardown skeleton.
- `harness/shakeout/slash_menu.ts`, `harness/shakeout/slash_choice_keys.ts` — how a gate types a slash command in the input bar and submits it (the `[data-input-bar]` textarea, type + Enter).
- `harness/shakeout/lib/daemon_api.ts` — `daemonOf(win)` to GET the session manifest and read `driver_params`.
- `harness/shakeout/lib/electron.ts` — `launchArgs`, `waitForApp`, `bindPaneAsUser`, `settled`, `waitForExpression`.
- `web/vm/session_controller.ts` — the `/think` command and `setReasoningEffort` (committed); the snapshot fields `think` and `reasoningEffort`.
- `web/vm/types.ts` — the snapshot's `reasoningEffort`.

## signal contract

### Emits

- None new. The command routes through the existing `SLASH_ROUTED`.

### Consumes

- `harness/shakeout/`, `globalThis.__vm`, the daemon API, the `/think` command.

### Invariants

- The gate types the command through the real input bar and submits it; it does not call `setReasoningEffort` directly.
- It asserts the single-knob rule end-to-end: after a level, `reasoningEffort` set and `think` null; after `off`, `think` false and `reasoningEffort` null.
- It reads the server manifest once (not only the client snapshot), so the assertion rests on the recorded `driver_params`.
- It is deterministic: the deterministic driver carries `driver_params` without running a model; no network beyond the local daemon.
- An unknown level is refused with no manifest change.

## artifact contract

### Files created

- `harness/shakeout/think_level.ts` — the gate.

### Files modified

- `package.json` — register `think_level` in the `gates:electron` chain, near `reveal_keys`.

### Content assertions

- After `/think high`: `globalThis.__vm.get(1).snapshot().reasoningEffort === "high"` and `.think === null`; and the daemon manifest's `driver_params.reasoning_effort === "high"`.
- After `/think off`: `.think === false` and `.reasoningEffort === null`.
- After `/think auto`: both null.
- After `/think turbo`: a refusal is shown and neither field changed from its prior value.
- The gate exits 0 on success, 1 with a named reason on failure; `package.json` lists `think_level` once and parses.

### Command exit codes

- `npx tsx harness/shakeout/think_level.ts` exits 0.
- `npm run typecheck` exits 0.
- `npm run lint` exits 0.

## observation contract

### Driving steps

- Launch Electron, bind pane 1, type each `/think` line in `[data-input-bar]` and press Enter, read `globalThis.__vm.get(1).snapshot()` between commands, and GET the manifest via `daemonOf(win)` after `/think high`.

### Expected state

- The snapshot and the server manifest carry the single-knob state per command; the unknown level is refused and changes nothing.

## done criteria

A registered Electron gate types `/think high|off|auto|turbo` in the real app and asserts the snapshot and the server manifest's `driver_params` for the single-knob state and the refusal, exits 0, typecheck and lint green.

## notes

- **Zero comments** beyond the SPDX header and one short purpose/steps header block, matching the other gates. Grep your diff for stray `//` past the header.
- Scope guard: the `/think`-to-manifest path only. Do NOT drive a live model or assert a real request's level — that leg needs Ollama and is covered at the responder (sprint-10) and resolver (sprint-13) seams. Do NOT touch product code.
- Submit the command the way `slash_menu.ts` does (type into `[data-input-bar]`, press Enter); wait with `waitForExpression` and `settled`, not fixed sleeps.
- Use `void test`-free gate structure (gates are scripts with a `main()`, not `node:test`); follow `reveal_keys.ts` exactly for launch, verdict, `cleanup({ keep })`, `process.exit`.
- Do NOT run the full gate chain or the 3-version matrix; run your gate alone plus typecheck and lint, and report each exit code.

## self-review checklist

- [ ] Scope names one verifiable property: `/think` in the real app carries the single-knob level to the snapshot and the server manifest.
- [ ] `context_files` names the gate pattern, the slash-input pattern, and the daemon API.
- [ ] Emits honest (none new).
- [ ] Artifact contract gradable; the per-command snapshot and manifest assertions are concrete.
- [ ] Observation contract present; the gate types real commands and reads the live snapshot and manifest.
- [ ] Scope held to the deterministic path; the live-model leg is left to the responder/resolver seams.
