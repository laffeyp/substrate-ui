---
id: 06
status: pending
phase: 3
pass_kind: functional
---

## scope

Step the reveal speed live, by key, without opening settings — the playback-rate control the Architect asked for ("speed it up and down with the key command ... really control the flow in real time"). Four chords, read by physical key so a held shift does not change which key they are:

- **⌘]** raises the reply reveal rate; **⌘[** lowers it.
- **⌘⇧]** raises the reasoning (thinking) reveal rate; **⌘⇧[** lowers it.

Each press steps the rate by a fixed amount (10 units/second) and clamps to the existing bounds (`0..REVEAL_RATE_MAX`, via `clampRate`). The rate is the same `revealRate` / `revealRateThinking` the settings dialog writes; a key press and a dialog move are the same setting, and the change persists to `localStorage` through the existing setters. The keys are inert in the editor view (it owns the bracket keys for indent) and otherwise act wherever the window has focus. Nothing else changes: no pause, no jump-to-live, no expand key (those are later slices), no policy change, no kernel or record change.

Done when: ⌘]/⌘[ step the reply rate and ⌘⇧]/⌘⇧[ step the reasoning rate, each clamped, persisted, and reflected in the settings dialog's rate controls; the chords return the new action from `windowKey` and `null` in the editor; `windowKey` is unit-tested for the four chords and the editor exclusion; and `npm run typecheck`, `npm run test:unit`, `npm run lint`, `npm run build` exit 0.

## prerequisites

- R1 and R2 (committed): the reveal reads `revealRate`/`revealRateThinking` from `settings.ts`; `setRevealRate`, `setRevealRateThinking`, and `clampRate` already exist there.

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `WORKING_AGREEMENT.md` — build commands, the canonical home registry.
- `process/planning/2026-12-07-streaming-model-output/RESEARCH-2026-12-08-realtime-delivery-and-thinking-control-r1.md` — "The primary use case: watch the reasoning, and steer it" (the live flow-control keys; the media-player metaphor, not zoom). This sprint is the speed keys only.
- `web/app/keymap.ts` — `windowKey(ev, ctx)` returns a `KeyAction` or null; the caller runs it. `KeyAction` is the union to extend; `KeyContext.editor` is the editor-open flag; the ⌥ chords (`ev.code === "KeyL"`) show the physical-key pattern to copy for the brackets (`ev.code === "BracketRight"` / `"BracketLeft"`). Note the status-literal gate: do not compare a value to the banned status words in quotes.
- `web/app/__tests__/keymap.spec.ts` — the spec style: `windowKey(key(...), ctx)` deep-equals the expected action. Extend it for the four chords and the editor exclusion.
- `web/app/App.tsx` — `windowKey` is called at ~816 and each `action.kind` is handled from ~844; `KEY_TARGET` maps a kind to its routed target. Add the handler that reads the current rate from the settings snapshot and calls `setRevealRate`/`setRevealRateThinking`, and map the new kind to `KeyRoutedTarget.WINDOW`.
- `web/app/state/settings.ts` — `setRevealRate`, `setRevealRateThinking`, `clampRate`, `REVEAL_RATE_MAX`; read only, do not modify (its sprint-annotation comments stay untouched).
- `web/app/Dialogs.tsx` — the REVEAL rate controls, to confirm a key press and the dialog read the same value.

## signal contract

### Emits

- None new. The existing `KeyRouted` instrumentation (App.tsx's `KEY_TARGET`/routed-target logging) covers the new kind; declare the new kind routes to `WINDOW`.

### Consumes

- `web/app/keymap.ts`, `web/app/App.tsx`, `web/app/state/settings.ts`.

### Invariants

- One `KeyAction` carries the direction and the channel; `windowKey` returns it only for the four chords, by physical `code`, and only when `ctx.editor` is false.
- The step is applied through the existing setters, so the rate stays clamped to `0..REVEAL_RATE_MAX` and persists to `localStorage`; no new storage, no new field.
- A key press and the dialog write the same `revealRate` / `revealRateThinking`; neither shadows the other.
- No pause, no jump-to-live, no expand key, no policy change, no kernel or record change, no new vocabulary tag.

## artifact contract

### Files modified

- `web/app/keymap.ts` — a `KeyAction` for the rate step (direction `up`/`down`, channel `reply`/`thinking`) and the four bindings, by `ev.code`, gated on `!ctx.editor`.
- `web/app/App.tsx` — handle the new kind: read the current rate from the settings snapshot, step it by 10, and call the matching setter; add the kind to `KEY_TARGET` as `WINDOW`.
- `web/app/__tests__/keymap.spec.ts` — tests for the four chords and the editor exclusion.

### Content assertions

- `keymap.ts` returns the rate action for `{ code: "BracketRight", metaKey: true }` (reply up), `BracketLeft` (reply down), the same two with `shiftKey: true` (thinking up/down), and returns `null` for all four when `ctx.editor` is true.
- `App.tsx` calls `setRevealRate` for the reply channel and `setRevealRateThinking` for the thinking channel, stepping by 10, with no direct `localStorage` or `settings.set` for the rate (the setters own that).
- The keymap spec asserts the four chords and the editor exclusion, by `ev.code`, with and without shift.

### Command exit codes

- `npm run typecheck` returns 0
- `npm run test:unit` returns 0
- `npm run lint` returns 0
- `npm run build` returns 0

## observation contract

### Driving steps

- `windowKey` is driven directly in the spec. The live look — focus a pane with a turn revealing, press ⌘]/⌘[ and ⌘⇧]/⌘⇧[, watch the reveal speed change and the settings dialog's rate controls move to match — is the supervisor's run after the build. The builder reports the four commands.

### Expected state

- ⌘] speeds the reply reveal, ⌘[ slows it; ⌘⇧]/⌘⇧[ do the same for the reasoning; the rate stops at 0 and at `REVEAL_RATE_MAX`; reopening settings shows the stepped value; the chords do nothing in the editor.

## done criteria

Four chords step the two reveal rates live through the existing setters, clamped and persisted, inert in the editor, unit-tested in `windowKey`, the four gates green.

## notes

- **Zero comments, zero new docstrings.** No `//`/`#` comment lines, no new doc blocks, in any file you touch. SPDX headers and `eslint-disable -- reason` are the only exceptions. Leave existing comments exactly as they are (keymap.ts and settings.ts carry sprint annotations). Grep your diff and delete any comment you added.
- Scope guard: speed keys only. No pause/resume, no jump-to-live, no expand/collapse reasoning — each is its own later slice. No change to the policy mechanism, settings fields, kernel, record, or vocabulary.
- Read the chords by `ev.code` (`BracketRight`/`BracketLeft`), as the ⌥ chords read `KeyL`/`KeyR`, so a shifted bracket (`}`/`{` in `ev.key`) still matches.
- Confirm against `web/electron/menu.ts` that no native menu item binds these chords (it binds ⌘N/O/S/W/⇧W/Z/⇧Z; the brackets are free). If a collision exists, STOP and report rather than shadowing a menu item.
- The step size is 10 units/second. Hold it as a named constant in App.tsx (not a magic number scattered), without a comment.

## self-review checklist

- [ ] Scope names one verifiable property: four chords step two rates through the existing setters.
- [ ] `context_files` includes the design/keymap context and the research doc.
- [ ] Emits honest (no new tag; routes to WINDOW).
- [ ] Artifact contract gradable; the chord and editor-exclusion assertions are concrete and by `ev.code`.
- [ ] Observation contract present; the live look is the supervisor's run.
- [ ] Scope held to the speed keys; pause, jump-to-live, and expand left to later slices.
