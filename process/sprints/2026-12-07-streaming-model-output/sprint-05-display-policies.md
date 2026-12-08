---
id: 05
status: pending
phase: 2
pass_kind: functional
---

## scope

Give the single reveal cursor (R1) three display policies, selected in settings, over one mechanism. R1 meters the live tail at each row's rate and shows nothing ahead of the cursor — that is the strict policy, and it is the only behaviour today. Add two more and a switch between them:

- **real-time** — the cursor sits at the arrived head: every frame shows the instant it lands, no metering. This is the view for watching reasoning to interrupt.
- **bounded offset** — the cursor meters as in strict, but never trails the arrived head by more than a capped number of units; when it falls further behind it snaps forward to `head − cap`. A smooth paced look that never goes stale.
- **strict** — today's R1 behaviour: advance only at the rate, reveal every unit in order, show nothing ahead of the cursor.

The choice between the three is a single pure function over the metered cursor and the arrived total; the hook calls it and renders its result. The default policy is `strict` — today's running behaviour is kept and stays the default; real-time and bounded-offset are alternatives the viewer switches into, nothing overwritten (BLACKBOARD 2026-12-08 user). Settled turns and loaded history still show in full at once under every policy. The rate and unit stay as they are; this sprint adds no preset and retunes no default rate (deferred, sprint-06).

Done when: a viewer can pick real-time, bounded-offset, or strict in settings; strict stays the default and is unchanged from R1; real-time shows the live tail in full as it arrives; bounded-offset reveals metered but never trails the head by more than the cap; the policy clamp is a unit-tested pure function; a loaded session shows everything at once under all three; and `npm run typecheck`, `npm run test:unit`, `npm run lint`, `npm run build` exit 0.

## prerequisites

- R1, the single timeline cursor (committed `e3528da5`): `web/reveal/transcript/reveal_text.ts` (`advanceTail`, `tailVisible`, `useTailReveal`, `liveTailOf`, `meteredRows`).

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `WORKING_AGREEMENT.md` — build commands, the canonical home registry.
- `process/planning/2026-12-07-streaming-model-output/RESEARCH-2026-12-08-realtime-delivery-and-thinking-control-r1.md` — the design. Read "Two realities, and the barrier" (the three policies as one mechanism, the display barrier) and "Default rate and mode presets" (what this sprint defers).
- `web/reveal/transcript/reveal_text.ts` — R1's cursor. The metered cursor comes from `advanceTail`; `useTailReveal` holds it per pane and renders `tailVisible`. The policy clamp wraps the metered cursor before it is rendered.
- `web/app/state/settings.ts` — the settings store, `localStorage`-only. `revealRate`, `revealUnit`, `revealRateThinking` and their setters (`setRevealRate`, `pickRevealUnit`) and the `readSaved`/`save` round-trip are the pattern to follow for the new fields. `REVEAL_RATE_MAX` and `clampRate` are the clamp pattern.
- `web/app/Dialogs.tsx` — the settings dialog. The REVEAL section (added U3) holds the rate and unit controls; the policy selector goes beside them, in the pattern of the existing chip rows (theme, unit).
- `process/planning/2026-09-14-flat-design-parity/PLAN-2026-09-14-r2-flat-design-parity.md` — the design canon (hard rule 8; this is UI-touching).
- `web/reveal/__tests__/reveal_tail.spec.ts` — R1's pure-function spec; extend it or add a sibling for the policy clamp.

## signal contract

### Emits

- None. Presentation; emits no signal and adds no vocabulary tag.

### Consumes

- `web/reveal/transcript/reveal_text.ts`, `web/app/state/settings.ts`, `web/app/Dialogs.tsx`.

### Invariants

- One mechanism: a single pure function maps (metered cursor, arrived total, policy, cap) to the displayed cursor. real-time returns the total; strict returns the metered cursor unchanged; bounded-offset returns `max(metered, total − cap)`, never above the total.
- The displayed cursor never exceeds the arrived total under any policy (the view shows only arrived text).
- Record order holds under every policy (the clamp moves one cursor; it never reorders rows).
- Settled turns and loaded history show in full under every policy — the boundary-less tail (`meteredRows` empty) still meters nothing and shows full.
- The advance and the policy clamp are pure; the rAF hook holds no business logic beyond driving them.
- No kernel change, no record change, no new vocabulary tag; the policy and cap stay `localStorage`-only.

## artifact contract

### Files created

- A spec under `web/reveal/__tests__/` for the policy-clamp pure function (or added to `reveal_tail.spec.ts`).

### Files modified

- `web/app/state/settings.ts` — add `RevealPolicy` (`"realtime" | "offset" | "strict"`) and `REVEAL_POLICIES`; `revealPolicy` (default `"strict"`) and `revealOffsetCap` (a positive unit count, default `80`) on `SettingsState` and the default store; validate both in `readSaved`; include both in `save`; add `pickRevealPolicy` and `setRevealOffsetCap` setters in the shape of the existing ones.
- `web/reveal/transcript/reveal_text.ts` — a pure `policyCursor(metered, total, policy, cap)` and its use in `useTailReveal`, which reads `revealPolicy`/`revealOffsetCap` from the settings snapshot it already subscribes to. Under `realtime` the hook renders the full tail with no rAF needed.
- `web/reveal/transcript/Transcript.tsx` — only if the policy must be read where the tail is assembled; prefer reading it inside `useTailReveal`.
- `web/app/Dialogs.tsx` — a policy selector (three options) in the REVEAL section, and the offset-cap control shown for `offset`.

### Content assertions

- `settings.ts` exports `REVEAL_POLICIES` with exactly `realtime`, `offset`, `strict`; `readSaved` admits `revealPolicy` only when it is one of those and `revealOffsetCap` only as a finite number `> 0`; the default store has `revealPolicy: "strict"`.
- `reveal_text.ts` exports `policyCursor`; for `realtime` it returns the total, for `strict` the metered input unchanged, for `offset` `Math.min(total, Math.max(metered, total - cap))`.
- A spec asserts the three policy outcomes, including that `offset` never returns above the total and never below the metered cursor, and that `realtime` returns the total for a partially-metered tail.

### Command exit codes

- `npm run typecheck` returns 0
- `npm run test:unit` returns 0
- `npm run lint` returns 0
- `npm run build` returns 0

## observation contract

### Driving steps

- The policy clamp is driven directly in the spec. The live look is the supervisor's `gates:electron` run after the build: open a session, watch a turn under each policy. The builder does not run the Electron gates; it reports the four commands above.

### Expected state

- real-time: the reasoning and reply fill as fast as they arrive, no metered delay; a long reasoning block is fully shown the instant its frames land.
- strict: unchanged from R1 — reasoning reveals to full before the reply, metered at the rate, nothing ahead of the cursor.
- offset: metered, but a cursor that falls more than the cap behind the head jumps forward so the view stays near live.
- Under all three, a freshly opened pane shows its rows (R1's fix holds) and a loaded session shows in full at once.

## done criteria

Three policies over one pure clamp, selectable in settings, default strict (today's behaviour kept); real-time shows the live tail as it arrives, strict unchanged, offset bounded; the clamp unit-tested; history instant under all three; the four gates green.

## notes

- **Zero comments, zero new docstrings.** No `//`/`#` comment lines, no new doc blocks, in any file you touch; the code documents itself. SPDX headers and `eslint-disable -- reason` are the only exceptions. Leave existing comments unchanged (settings.ts carries sprint annotations — do not touch them); grep your diffs and delete any comment you added.
- Scope guard: this sprint adds the three policies and their switch. Do NOT add presets or change any default rate — that is sprint-06. Do NOT add the live-speed keys — that is R3. Do NOT touch the kernel, the record, or the vocabulary.
- The status-literal pre-commit gate (`substrate/scripts/check_status_literals.sh`, run on commit, not by `test:unit`) rejects a `==`/`===` against the words `ended parked interrupted running exited stopped incomplete paused finalised failed live` in quotes. The policy value `"realtime"` is safe; do not name a policy or compare a value with one of those words. If you must branch on such a value, hold the set in an array/`Set` literal and test membership, as R1 did with `HARD_BOUNDARY_ROLES`.
- Keep `policyCursor` pure and DOM-free: it takes numbers and the policy, returns a number. The hook reads the policy from the settings snapshot it already has.
- Under `realtime`, do not run a per-frame rAF that never changes the cursor; render the full tail and let the effect stay idle.
- If honouring the policy inside `useTailReveal` turns out to need the arrived total where the hook does not have it, STOP and report rather than threading state through the DOM.

## self-review checklist

- [ ] Scope names one verifiable property: one clamp, three policies, default strict (current behaviour kept).
- [ ] `context_files` includes the design canon (hard rule 8) and the research doc.
- [ ] Emits honest (none).
- [ ] Artifact contract gradable; the policy-clamp spec is concrete (three outcomes, offset bounds).
- [ ] Observation contract present; the live look is the supervisor's gate run.
- [ ] Scope held to the policy mechanism; presets, default rate, and keys left to sprint-06 and R3.
