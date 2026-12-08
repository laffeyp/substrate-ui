---
id: 14
status: pending
phase: 4
pass_kind: functional
repo: substrate-ui
---

## scope

Extend the `/think` slash command from the on/off/auto switch to the reasoning levels, writing the `reasoning_effort` the resolver now carries (sprint-13). Today `/think <on|off|auto>` sets `driver_params.think` (a bool, or unset for auto). Add the levels and keep one coherent state, so the two knobs never contradict:

- `/think off` → `think=false`, and clear `reasoning_effort`.
- `/think auto` → clear `think` and clear `reasoning_effort` (the per-model probe decides).
- `/think on` → `think=true`, and clear `reasoning_effort` (plain on, the model's default level).
- `/think <minimal|low|medium|high|xhigh>` → set `reasoning_effort` to the level and clear `think` (the level governs and implies reasoning on).

So exactly one of `think` / `reasoning_effort` is ever set; setting either input clears the other. The command's no-argument form shows the effective state: the level when `reasoning_effort` is set, else on/off/auto from `think`. The level reaches each driver through the resolver already (sprint-13): Ollama's `think` field, claude `--effort`, codex `-c model_reasoning_effort=`, cursor's `--model` bracket. The kernel validates the level's shape; an unsupported one is the provider's to reject.

Done when: `/think high` sets `driver_params.reasoning_effort="high"` and clears `think`; `/think off` sets `think=false` and clears `reasoning_effort`; `/think auto` clears both; the no-arg form reports the effective state; an unknown argument is refused with the full usage; the snapshot carries the current level for display; and `npm run typecheck`, `npm run test:unit`, `npm run lint`, `npm run build` exit 0.

## prerequisites

- sprint-09, sprint-10, sprint-13 (committed): the kernel, the Ollama responder, and the resolver all carry `reasoning_effort`.

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `WORKING_AGREEMENT.md` — build commands, canonical home registry.
- `process/planning/2026-12-07-streaming-model-output/RESEARCH-2026-12-08-realtime-delivery-and-thinking-control-r1.md` — "Thinking level" (R4): surface it as a slash command, "as /think is today, extended from on/off to the driver's levels."
- `web/vm/session_controller.ts` — the `/think` command in `slashCommands()` (~1330), `setThink` (~1501, the read-current-PATCH pattern to mirror), and where `think` is read from `driver_params` into the snapshot: the ack path (~710) and the manifest path (~1049). The command, the new setter, the `setThink` clear, and the snapshot reads live here.
- `web/vm/types.ts` — the snapshot's `think` field (~222, "the model's thinking switch: driver_params.think; null is unset"); add the `reasoningEffort` field beside it.
- `web/reveal/__tests__/think_switch.spec.ts` — the existing `/think` test (sprint 553); extend it or add a sibling for the levels and the coherent-state clearing.
- `web/app/__tests__/slash.spec.ts` — the slash-command routing test, if the command's choices/usage are asserted there.
- `../substrate/src/substrate/session/registry.py` — the kernel's accepted levels `{off, minimal, low, medium, high, xhigh}` (committed); the command's level set must match (minus `off`, which stays the `think` switch's word here).

## signal contract

### Emits

- None new. The command routes through the existing `SLASH_ROUTED`; no tag is added.

### Consumes

- `web/vm/session_controller.ts`, `web/vm/types.ts`.

### Invariants

- Exactly one of `driver_params.think` and `driver_params.reasoning_effort` is set at a time; setting either via `/think` clears the other, so the state is never contradictory.
- The level set offered by the command is `{minimal, low, medium, high, xhigh}`; `on`/`off`/`auto` keep their current `think` meaning. `off` clears any level; `auto` clears both.
- The setter mirrors `setThink`: read the session's current `driver_params`, change only the relevant keys, PATCH the whole dict (a picked `driver_version`/`num_ctx` survives); before the session opens, hold the pick in the snapshot and let `openSession` carry it.
- The snapshot's `reasoningEffort` reflects the manifest/ack `driver_params.reasoning_effort` (a string, or null unset), read the same way `think` is.
- No kernel, responder, record, or vocabulary change; the level values are not re-validated client-side beyond the command's own choice list (the kernel is the validator).

## artifact contract

### Files modified

- `web/vm/session_controller.ts` — the `/think` command's `choices`, `usage`, `current`, and `run` extended to the levels; a `setReasoningEffort(level)` mirroring `setThink` (sets `reasoning_effort`, clears `think`); `setThink` extended to clear `reasoning_effort`; the ack and manifest snapshot reads populate `reasoningEffort`.
- `web/vm/types.ts` — a `reasoningEffort: string | null` field on the snapshot beside `think`.
- `web/reveal/__tests__/think_switch.spec.ts` (or a sibling) — tests for the levels and the coherent-state clearing.

### Content assertions

- The `/think` command's `choices` include `minimal`, `low`, `medium`, `high`, `xhigh` alongside `on`, `off`, `auto`; its `usage` lists them.
- `/think high` results in a PATCH whose `driver_params` has `reasoning_effort: "high"` and no `think`; `/think off` has `think: false` and no `reasoning_effort`; `/think auto` has neither; `/think on` has `think: true` and no `reasoning_effort`.
- An unknown argument (e.g. `/think turbo`) is refused with the usage line and sends no PATCH.
- The snapshot's `reasoningEffort` is the manifest/ack `reasoning_effort` or null; `types.ts` declares the field.
- The no-argument `/think` reports the level when set, else on/off/auto.

### Command exit codes

- `npm run typecheck` returns 0
- `npm run test:unit` returns 0
- `npm run lint` returns 0
- `npm run build` returns 0

## observation contract

### Driving steps

- The test drives the command's `run` with each argument (a fake client capturing the PATCH body, as the existing `think_switch.spec.ts` does) and asserts the PATCH `driver_params` and the snapshot. No live model.

### Expected state

- Each argument yields the coherent single-knob state above; the snapshot shows the effective reasoning setting.

## done criteria

`/think` carries the reasoning levels, writing `reasoning_effort` and clearing `think` (and the reverse for on/off/auto), the state always single-knob, the snapshot shows the level, an unknown argument refused, the four gates green.

## notes

- **Zero comments, zero new docstrings** beyond what the file carries; the existing `/think` command and `setThink` have their sprint-553 comments — leave them, and do not narrate the new branch. Grep your diff for added `#`/`//` and remove them.
- Scope guard: the `/think` command and its state only. Do NOT change the kernel, the responders, or the resolver (all committed). Do NOT add the reasoning-level end-to-end gate (next). Do NOT build a separate `/effort` command — the research says extend `/think`.
- Mirror `setThink` exactly for the read-current/PATCH/snapshot-echo flow, including the before-session-opens branch (`this.patch({...})` and the control row).
- The status-literal gate bans `==`/`===` against the status words in quotes; none of the level tokens is banned, and `"off"`/`"on"`/`"auto"` are not banned, so direct comparisons are fine. Prefer a set-membership test for the level list.

## self-review checklist

- [ ] Scope names one verifiable property: `/think` carries levels, writing `reasoning_effort` and keeping a single-knob state.
- [ ] `context_files` names the command, `setThink`, the snapshot reads, and the test.
- [ ] Emits honest (none new).
- [ ] Artifact contract gradable; the per-argument PATCH assertions are concrete.
- [ ] Observation contract present; the command's `run` is driven with a fake client.
- [ ] Scope held to the command; the e2e gate is next.
