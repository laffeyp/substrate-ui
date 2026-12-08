---
id: 08
status: pending
phase: 3
pass_kind: functional
---

## scope

Expand or collapse the reasoning by key, across the window — the analogue of ⌘E for tool output, which the Architect named. Today a thinking row is collapsed to one line and a click on it toggles that row alone (`ThinkingCard`, per-seq in `openBySeq`); ⌘E (`toggle-tools`) instead cycles the tool-output mode globally through settings. This sprint adds the reasoning counterpart:

- **⌘T** toggles a global "reasoning expanded" state. Expanded, every thinking row shows its whole text; collapsed, every one clamps to a line. The toggle acts on all reasoning at once, so a per-row click made earlier does not leave one row out of step — pressing ⌘T brings them all to the new state.
- A click on a single thinking row still works, overriding that row until the next ⌘T.

The global state is a saved preference (like the tool-output mode), kept in `settings.ts` and `localStorage`. No change to the reveal cursor, the policy, the rate, the kernel, the record, or the vocabulary. This is the last of the flow-control keys; presets and thinking levels are separate.

Done when: ⌘T expands all thinking rows and ⌘T again collapses them; a row clicked open or shut follows its own click until the next ⌘T, which overrides it; the open-state rule is a unit-tested pure function; `windowKey` returns the new action for ⌘T and the key persists; and `npm run typecheck`, `npm run test:unit`, `npm run lint`, `npm run build` exit 0.

## prerequisites

- sprint-06 (the live-key pattern: a `KeyAction`, a binding, an App.tsx handler) and the existing `toggle-tools`/`toggleToolOutputMode` as the global-toggle precedent.

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `WORKING_AGREEMENT.md` — build commands, the canonical home registry.
- `process/planning/2026-12-07-streaming-model-output/RESEARCH-2026-12-08-realtime-delivery-and-thinking-control-r1.md` — "The primary use case" (the expand/collapse-reasoning key, the ⌘E analogue). This sprint is that key only.
- `web/reveal/transcript/ThinkingCard.tsx` — the thinking row: collapsed state per seq in the module map `openBySeq`, a `<details>` whose click toggles the row. The global state is read here and reconciled with the per-row override.
- `web/app/state/settings.ts` — the store, `localStorage`-only, `subscribe`/`getSnapshot`. `toolView` and `pickToolView` (which calls `setToolView` and `save`) are the precedent for a saved global toggle with a setter; `readSaved`/`save` are the round-trip. The new field joins both.
- `web/app/keymap.ts` — `windowKey`/`KeyAction`; `toggle-tools` is `plainCmd && key === "e"` (line ~94) — the ⌘T binding mirrors it as `plainCmd && key === "t"`.
- `web/app/__tests__/keymap.spec.ts` — add the ⌘T assertion to the existing "the ⌘ keys" test (keep the file at 8 `test()` blocks, the eslint-suppressions baseline).
- `web/app/App.tsx` — the `toggle-tools` handler (`toggleToolOutputMode(ToolOutputModeSetCause.KEY)`, line ~894) is the template; add the reasoning toggle beside it and the kind to `KEY_TARGET` as `WINDOW`.
- `process/planning/2026-09-14-flat-design-parity/PLAN-2026-09-14-r2-flat-design-parity.md` — the design canon (hard rule 8; this is UI-touching).

## signal contract

### Emits

- None new. The existing `KEY_ROUTED` covers ⌘T; declare the kind routes to `WINDOW`. If the tool-output toggle emits a settings/cause signal worth mirroring, follow that precedent; do not invent a tag.

### Consumes

- `web/reveal/transcript/ThinkingCard.tsx`, `web/app/state/settings.ts`, `web/app/keymap.ts`, `web/app/App.tsx`.

### Invariants

- A pure function gives a row's open state from its per-row override and the global flag: the override when the row has one for the current toggle generation, else the global flag.
- ⌘T flips the global flag and advances a generation, so every row drops its stale per-row override and follows the new flag; a later click sets the override again.
- The global flag is saved to `localStorage` and restored, like `toolView`; the generation is transient.
- A click on one row changes that row only; ⌘T changes all.
- No reveal-cursor, policy, rate, kernel, record, or vocabulary change.

## artifact contract

### Files modified

- `web/app/state/settings.ts` — a `thinkingOpen` boolean (default `false`, today's collapsed look) on `SettingsState`, the default store, `readSaved` and `save`; a `toggleThinkingOpen` setter (mirroring `pickToolView`). A transient generation counter for the override reset, held in the store but not in `save` (or a module counter in ThinkingCard — the builder picks the cleaner home and states it).
- `web/reveal/transcript/ThinkingCard.tsx` — read `thinkingOpen` (and the generation) from the settings store via `useSyncExternalStore`; a row's open state is the pure reconcile of its per-seq override and the global flag; a click sets the override; a generation change drops the override so the row follows the flag.
- `web/app/keymap.ts` — a `KeyAction` for the reasoning toggle, bound to `plainCmd && key === "t"`.
- `web/app/App.tsx` — handle the kind by calling `toggleThinkingOpen`; add the kind to `KEY_TARGET` as `WINDOW`.
- `web/app/__tests__/keymap.spec.ts` — the ⌘T assertion in the existing "the ⌘ keys" test.
- A spec for the open-state reconcile pure function (new file under `web/reveal/__tests__/`, or added to an existing reveal spec).

### Content assertions

- `settings.ts` has `thinkingOpen` (default `false`) in the default store, admitted by `readSaved` only as a boolean, written by `save`, and flipped by `toggleThinkingOpen`.
- `keymap.ts` returns the reasoning-toggle action for `{ key: "t", metaKey: true }` and `null` for ⌘⇧T, ⌥⌘T and a bare `t` (mirroring `toggle-tools`).
- `ThinkingCard.tsx` exports (or imports from a shared home) a pure function `rowOpen(override, globalOpen)` returning `override ?? globalOpen`; the card uses it; a generation change clears the override.
- A spec asserts `rowOpen`: an override of `true`/`false` wins over the global flag; `undefined` falls through to the flag.

### Command exit codes

- `npm run typecheck` returns 0
- `npm run test:unit` returns 0
- `npm run lint` returns 0
- `npm run build` returns 0

## observation contract

### Driving steps

- The reconcile function is driven in the spec. The live look — a turn with reasoning, press ⌘T to expand every thinking row, ⌘T again to collapse them, click one row to override it, press ⌘T and see it fall back in line — is the supervisor's run after the build. The builder reports the four commands.

### Expected state

- ⌘T expands all thinking rows; ⌘T again collapses all; a clicked row holds until the next ⌘T; the state survives a reload (the flag is saved).

## done criteria

⌘T toggles reasoning expansion across the window, per-row clicks override until the next ⌘T, the open-state reconcile unit-tested, the flag persisted, `windowKey` tested for ⌘T, the four gates green.

## notes

- **Zero comments, zero new docstrings.** No `//`/`#` comment lines, no new doc blocks, in any file you touch (ThinkingCard.tsx and settings.ts carry header/sprint comments — leave them). SPDX headers and `eslint-disable -- reason` are the only exceptions. Grep your diff and delete any comment you added.
- Scope guard: the expand/collapse-reasoning key only. No presets, no default-rate change, no thinking-level control, no reveal-cursor or policy change, no kernel/record/vocabulary change.
- `toggle-tools` reads `key === "e"` (lowercase `ev.key`); mirror it with `key === "t"`. Confirm `web/electron/menu.ts` binds no ⌘T (it binds ⌘N/O/S/W/⇧W/Z/⇧Z); if it does, STOP and report.
- Keep the reconcile pure and DOM-free (two booleans in, a boolean out) so the spec drives it. The generation reset is component wiring, checked by typecheck/build.
- The status-literal gate bans `==`/`===` against the words ended/parked/interrupted/running/exited/stopped/incomplete/paused/finalised/failed/live in quotes; nothing here needs those words.

## self-review checklist

- [ ] Scope names one verifiable property: ⌘T toggles reasoning across the window, clicks override until the next ⌘T.
- [ ] `context_files` includes the design canon (hard rule 8), the ThinkingCard seam, and the research doc.
- [ ] Emits honest (no new tag; routes to WINDOW).
- [ ] Artifact contract gradable; the `rowOpen` reconcile spec is concrete.
- [ ] Observation contract present; the live look is the supervisor's run.
- [ ] Scope held to the expand key; presets and thinking levels left to later.
