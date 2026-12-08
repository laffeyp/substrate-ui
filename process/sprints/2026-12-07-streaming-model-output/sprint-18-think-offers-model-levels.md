---
id: 18
status: pending
phase: 4
pass_kind: functional
repo: substrate-ui
---

## scope

Make `/think` offer the selected model's advertised reasoning levels, not a fixed eight (BLACKBOARD 2026-12-08 user). The roster now carries them (sprint-17: `/api/models` → `reasoning_levels` keyed by model/driver → `{levels, default, can_disable}`). Read that into the snapshot and drive the `/think` command from it.

- **ModelsRoster + snapshot.** Add `reasoning_levels?: Record<string, { levels: string[]; default: string | null; can_disable: boolean }>` to `ModelsRoster`; in `loadDriverRoster`, patch a `reasoningLevels` map into the snapshot (the pattern `cliVersions` uses). Add `reasoningLevels` to the `Snapshot` and `EMPTY_SNAPSHOT`.
- **Offered set.** For the current driver/model (`this.snap.driver` is the key — an Ollama model name, or a CLI driver name), the command offers: `"auto"` always; `"off"` only if that model's `can_disable`; then the model's `levels` (which for a boolean-only model is `["on"]`). A model with no entry or an empty `levels` and no `can_disable` offers only `"auto"` and the command's no-arg form says the model has no thinking control.
- **Routing (single-knob, unchanged from sprint-14).** `"auto"` → `setThink("auto")` (clears both); `"off"` → `setThink("off")`; `"on"` → `setThink("on")`; any other offered token (a level) → `setReasoningEffort(level)`. An argument not in the current model's offered set is refused with the offered list and sends no PATCH — so `/think max` on a model whose set is `{low,high}` is refused, not a silent no-op.
- **current().** Show the current level if `reasoningEffort` is set, else on/off/auto from `think`.

The fixed `THINK_LEVELS` set is removed; the levels come from the roster. No kernel, responder, resolver, or server change (all committed).

Done when: `/think` on a model offers exactly that model's advertised levels (plus auto, and off when it can disable); a level the model does not advertise is refused; a non-thinking model offers only auto and says so; `current()` reflects the state; and `npm run typecheck`, `npm run test:unit`, `npm run lint`, `npm run build` exit 0.

## prerequisites

- sprint-14 (`/think` single-knob command), sprint-16 (kernel shape-only), sprint-17 (roster carries `reasoning_levels`) — all committed.

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `WORKING_AGREEMENT.md` — build commands.
- `web/vm/session_controller.ts` — `ModelsRoster` (~161; add the field); `loadDriverRoster` (~404; patches `cliVersions` — mirror for `reasoningLevels`); the `/think` command and `THINK_LEVELS` (~281, ~1337; replace the fixed set with the roster lookup); `setThink`/`setReasoningEffort` (committed; unchanged); `this.snap.driver`.
- `web/vm/types.ts` — the `Snapshot`; add `reasoningLevels` beside `cliVersions`/`reasoningEffort`.
- `web/reveal/__tests__/think_switch.spec.ts` — the `/think` test (fake client); extend it: a roster with a model offering `{levels:["low","high","max"], can_disable:true}` offers off/auto/low/high/max and refuses `minimal`; a boolean-only model offers off/auto/on; a non-thinking model offers only auto. Use `void test(` (the file was converted in sprint-14).
- `tests/test_roster_reasoning_levels_17.py` — the server payload shape the UI consumes (for reference).

## signal contract

### Emits
- None new. The command routes through the existing `SLASH_ROUTED`.

### Consumes
- `web/vm/session_controller.ts`, `web/vm/types.ts`.

### Invariants
- The `/think` offered set is derived from `snap.reasoningLevels[snap.driver]`: `auto` always, `off` iff `can_disable`, then `levels`. Never a hardcoded level list.
- An argument outside the offered set is refused with the offered list and sends no PATCH.
- Routing keeps the single-knob rule (sprint-14): on/off/auto → `setThink`; a level → `setReasoningEffort`.
- A model with no levels and no `can_disable` offers only `auto`; the no-arg form says there is no thinking control.
- `reasoningLevels` is read from the roster the way `cliVersions` is; absent → an empty map, and `/think` falls back to offering just `auto`.
- No kernel/responder/resolver/server/vocabulary/record change.

## artifact contract

### Files modified
- `web/vm/session_controller.ts` — the `ModelsRoster` field; `loadDriverRoster` patch; the `/think` command's `choices`/`current`/`run` computed from `snap.reasoningLevels[snap.driver]`; remove `THINK_LEVELS`.
- `web/vm/types.ts` — `reasoningLevels: Record<string, { levels: string[]; default: string | null; can_disable: boolean }>` on the `Snapshot` (and `EMPTY_SNAPSHOT`).
- `web/reveal/__tests__/think_switch.spec.ts` — the dynamic-offer and refusal tests.

### Content assertions
- With `reasoningLevels = { "m": { levels: ["low","high","max"], default: "high", can_disable: true } }` and `snap.driver = "m"`: `/think low|high|max` sets `reasoning_effort`; `/think off` and `/think auto` work; `/think minimal` is refused with the offered list and no PATCH.
- A boolean-only entry (`levels:["on"], can_disable:true`) offers off/auto/on; `/think on` sets `think=true`.
- An entry with `levels:[]` and `can_disable:false` (or no entry) offers only `auto`; `/think`'s no-arg text says the model has no thinking control.
- `THINK_LEVELS` is gone; the offered set is computed from the snapshot.

### Command exit codes
- `npm run typecheck`, `npm run test:unit`, `npm run lint`, `npm run build` — each 0.

## observation contract

### Driving steps
- The test builds a controller with a crafted `reasoningLevels` snapshot and drives the `/think` command's `run` with each argument (fake client capturing the PATCH), asserting the PATCH and the refusal. The live look — open a thinking Ollama model, type `/think`, see only its real levels — is the supervisor's run.

### Expected state
- `/think` offers exactly the model's levels; an unadvertised level is refused; a non-thinking model offers only auto.

## done criteria
`/think` offers the selected model's advertised reasoning levels (auto always, off when disable-able), refuses an unadvertised level, says so for a non-thinking model, the fixed set gone, the four gates green.

## notes
- **Zero comments, zero new docstrings** beyond what the file carries. No inline narration. Grep your diff.
- Scope guard: the UI consuming the roster levels only. Do NOT change the kernel, responders, resolver, or server (all committed). Do NOT re-add a hardcoded level set.
- The command's `choices` must be computed from `this.snap` when `slashCommands()` builds the list (as `current` already reads `this.snap`), so the offered set follows the selected model live.
- Keep the single-knob routing from sprint-14 intact (setThink clears the level, setReasoningEffort clears think).
- Use `void test(` in the spec (sprint-14 converted the file; do not re-introduce a suppression).
- The status-literal gate bans `==`/`===` against the status words in quotes; the level tokens and on/off/auto are not banned; prefer set membership for the offered-set check.

## self-review checklist
- [ ] Scope: `/think` offers the selected model's advertised levels, no fixed set.
- [ ] `context_files` names the roster parse, the command, and the snapshot.
- [ ] Emits honest (none).
- [ ] Artifact gradable; the offer/refuse/boolean-only/non-thinking cases are concrete.
- [ ] Observation present (crafted roster snapshot; live look is the supervisor's).
- [ ] Scope held to the UI; kernel/server committed.
