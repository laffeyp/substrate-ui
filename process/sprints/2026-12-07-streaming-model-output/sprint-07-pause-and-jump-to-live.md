---
id: 07
status: pending
phase: 3
pass_kind: functional
---

## scope

Hold the reveal where it is, and snap it back to now — the two flow controls the Architect named: stop on a line of reasoning to read it, then let it run on, or jump straight to the current state. Two chords on the focused pane:

- **⌘.** pauses the reveal, and pressed again resumes it. While paused the displayed cursor is frozen where it stood; the record keeps arriving (this is a display pause, not a model pause). On resume the cursor runs on from where it stopped.
- **⌘⇧.** jumps to live: the cursor snaps to the arrived head (everything now shown) and any pause clears.

Pause freezes the cursor under every policy, including real-time — real-time otherwise pins the cursor to the head, so without the freeze a pause there would do nothing. Pause and jump-to-live are per pane, keyed by the pane the window has focused; a second pane reveals on its own. The state is transient per pane — it is not a saved setting and does not touch `localStorage`, the policy, the rate, the kernel, the record, or the vocabulary. No expand key here (that is the next slice).

Done when: ⌘. on the focused pane freezes its reveal at the current position and a second ⌘. resumes it; ⌘⇧. shows the whole arrived tail at once and clears the pause; both hold under strict, offset, and real-time; the displayed-cursor rule (paused freezes, else the policy clamp) is a unit-tested pure function; `windowKey` returns the new action for the two chords and `null` in the editor; and `npm run typecheck`, `npm run test:unit`, `npm run lint`, `npm run build` exit 0.

## prerequisites

- R1 (the pane cursor and `useTailReveal`), R2 (`policyCursor`), sprint-06 (the live-key pattern in keymap.ts + App.tsx): all committed.

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `WORKING_AGREEMENT.md` — build commands, the canonical home registry.
- `process/planning/2026-12-07-streaming-model-output/RESEARCH-2026-12-08-realtime-delivery-and-thinking-control-r1.md` — "The primary use case: watch the reasoning, and steer it" (pause/resume and jump-to-live; the display pause versus the model barrier). This sprint is pause and jump-to-live only.
- `web/reveal/transcript/reveal_text.ts` — `useTailReveal` holds the per-pane cursor in `cursorByPane` and drives it with one rAF; `policyCursor` (R2) maps the metered cursor and the total to the displayed cursor. The displayed-cursor rule and the per-pane pause store go here.
- `web/reveal/transcript/Transcript.tsx` — the call: `useTailReveal(String(props.paneId), \`${sessionKey}:${tail.boundary}\`, rows)`; the pane key is `String(props.paneId)`.
- `web/app/keymap.ts` — `windowKey`/`KeyAction`; sprint-06's `reveal-rate` by `ev.code` is the pattern to copy; read ⌘. by `ev.code === "Period"` so a shifted period (`>` in `ev.key`) still matches. `ctx.editor` is the editor flag.
- `web/app/__tests__/keymap.spec.ts` — the spec style; add to the existing "the ⌘ keys" test to keep the file's `test()` count at its eslint-suppressions baseline of 8 (sprint-06 note).
- `web/app/App.tsx` — the key handler (the `reveal-rate` branch is the template); the focused pane is `this.state.focused`; `KEY_TARGET` maps a kind to its routed target. The handler calls the reveal_text pause/jump functions with `String(this.state.focused)`.
- `web/app/state/settings.ts` — the settings store and its `subscribe`/`getSnapshot`, the pattern for a small external store the hook can read with `useSyncExternalStore`. Read only; do not modify.

## signal contract

### Emits

- None new. The existing `KEY_ROUTED` instrumentation covers the chords; declare the new kind routes to `WINDOW`.

### Consumes

- `web/reveal/transcript/reveal_text.ts`, `web/app/keymap.ts`, `web/app/App.tsx`.

### Invariants

- A pure function gives the displayed cursor: when paused it returns the frozen held cursor (clamped to the arrived total); otherwise it returns `policyCursor(metered, total, policy, cap)`. It never exceeds the total.
- Pause freezes under every policy: when paused, the rAF does not advance the cursor and the policy clamp is not applied, so real-time does not pull the frozen cursor to the head.
- Resume continues from the frozen cursor; it does not restart or skip.
- Jump-to-live sets the pane's cursor to the arrived total and clears the pause in one action.
- Pause and jump-to-live are per pane, keyed by `String(paneId)`; toggling one pane does not change another.
- The pause state is transient and in-memory; no `localStorage`, no settings field, no policy/rate/kernel/record/vocabulary change.

## artifact contract

### Files modified

- `web/reveal/transcript/reveal_text.ts` — a per-pane pause store (a module map with a subscribe/notify, read by the hook through `useSyncExternalStore`), the exported `pauseReveal(paneKey)` (toggle) and `jumpToLive(paneKey)`, and the displayed-cursor pure function used by `useTailReveal`. While paused the rAF effect does not advance the cursor.
- `web/app/keymap.ts` — a `KeyAction` for the flow control (`op: "pause" | "live"`) and the two bindings by `ev.code === "Period"` (plain ⌘ for pause, ⌘⇧ for live), gated on `!ctx.editor`.
- `web/app/App.tsx` — handle the new kind: call `pauseReveal(String(this.state.focused))` or `jumpToLive(String(this.state.focused))`; add the kind to `KEY_TARGET` as `WINDOW`.
- `web/app/__tests__/keymap.spec.ts` — assertions for the two chords and the editor exclusion, added to the existing "the ⌘ keys" test.
- A spec for the displayed-cursor pure function and the pause store (new file under `web/reveal/__tests__/`, or added to `reveal_tail.spec.ts`).

### Content assertions

- `reveal_text.ts` exports `pauseReveal`, `jumpToLive`, and the displayed-cursor function; the function returns the frozen held cursor when paused (clamped to the total) and `policyCursor(...)` otherwise, and is never above the total.
- `keymap.ts` returns the flow action for `{ code: "Period", metaKey: true }` (pause) and the same with `shiftKey` (live), and `null` for both when `ctx.editor` is true.
- `App.tsx` passes `String(this.state.focused)` to the reveal_text functions and adds the kind to `KEY_TARGET` as `WINDOW`; it does not reach into `cursorByPane` directly.
- A spec asserts: paused freezes the displayed cursor under real-time (metered below total, paused, displayed equals the frozen value, not the total); resume continues from the frozen value; jump-to-live yields the total and clears the pause; a second pane's state is independent.

### Command exit codes

- `npm run typecheck` returns 0
- `npm run test:unit` returns 0
- `npm run lint` returns 0
- `npm run build` returns 0

## observation contract

### Driving steps

- The displayed-cursor function and the pause store are driven directly in the spec. The live look — focus a pane mid-reveal under strict, press ⌘. and watch it freeze, press again and watch it run on, press ⌘⇧. and watch it show the whole tail; repeat under real-time to confirm the freeze holds — is the supervisor's run after the build. The builder reports the four commands.

### Expected state

- Strict/offset: ⌘. freezes the reveal on the current line; ⌘. again runs it on from there; ⌘⇧. shows the whole arrived tail.
- Real-time: ⌘. freezes the reveal below the head (it does not stay pinned to the head); ⌘⇧. returns it to the head.
- A second pane reveals on its own; the focused pane alone responds.

## done criteria

Per-pane pause/resume and jump-to-live on the focused pane, freezing under every policy, resume continuing from the hold, jump-to-live snapping to the head and clearing the pause; the displayed-cursor rule and the store unit-tested; `windowKey` tested for the two chords and the editor exclusion; the four gates green.

## notes

- **Zero comments, zero new docstrings.** No `//`/`#` comment lines, no new doc blocks, in any file you touch. SPDX headers and `eslint-disable -- reason` are the only exceptions. Leave existing comments exactly as they are. Grep your diff and delete any comment you added.
- Scope guard: pause/resume and jump-to-live only. No expand/collapse-reasoning key (next slice), no presets, no policy or rate change beyond freezing the cursor, no kernel/record/vocabulary change.
- Read the chord by `ev.code === "Period"`, not `ev.key`, so a shifted period still matches (as sprint-06 read the brackets by code).
- Confirm `web/electron/menu.ts` binds no `.`/Period accelerator (it binds ⌘N/O/S/W/⇧W/Z/⇧Z); if one exists, STOP and report rather than shadow it.
- Keep the pause store minimal and in `reveal_text.ts` (the canonical home of the pane cursor), read by the hook with `useSyncExternalStore` so an external toggle re-renders. Do not thread pause state through the DOM or through App's React tree.
- The displayed-cursor function must be pure and DOM-free (numbers and the paused flag in, a number out), so the spec drives it without a renderer.

## self-review checklist

- [ ] Scope names one verifiable property: per-pane pause freezes under every policy; jump-to-live snaps to the head.
- [ ] `context_files` includes the reveal/keymap seams and the research doc.
- [ ] Emits honest (no new tag; routes to WINDOW).
- [ ] Artifact contract gradable; the freeze-under-real-time and independence assertions are concrete.
- [ ] Observation contract present; the live look is the supervisor's run.
- [ ] Scope held to pause and jump-to-live; the expand key, presets, and thinking levels left to later slices.
