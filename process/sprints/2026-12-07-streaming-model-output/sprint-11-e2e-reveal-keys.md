---
id: 11
status: pending
phase: 5
pass_kind: functional
repo: substrate-ui
---

## scope

The end-to-end gate missing for the reveal keys whose effect is a settings change: the speed keys (sprint-06) and the expand-reasoning key (sprint-08). Today those keys have unit tests of `windowKey` and the pure reconcile, and nothing drives the real app. This gate launches Electron, presses the real chords, and asserts the live settings store moved — the observation contract the key sprints deferred.

The settings store is on `globalThis.__substrateSettings` (a gate reads `globalThis.__substrateSettings.getSnapshot()`, as `editor_chips.ts` reads `globalThis.__substrateEditor.getSnapshot()`). The expand key also opens the thinking rows' `<details>`.

Steps and assertions:

- **Speed keys.** Read `revealRate`. Press ⌘] and assert `revealRate` rose by 10; press ⌘[ and assert it fell by 10. Press ⌘⇧] / ⌘⇧[ and assert `revealRateThinking` rose / fell by 10, with `revealRate` unchanged. Step ⌘[ at the floor and assert `revealRate` clamps at 0 (never negative). 
- **Editor-inert.** Open the editor (⌘⇧E), press ⌘] and ⌘[, assert `revealRate` did not move (the editor owns the brackets), then leave the editor.
- **Expand key.** Read `thinkingOpen` (false by default). Press ⌘T and assert `thinkingOpen` is true; press ⌘T and assert it is false. With a bound pane showing at least one thinking row, after ⌘T to expand, assert its `<details>` is `open`.

Done when: the gate drives the real chords and asserts the store and the `<details>` as above; it passes; it is registered in `package.json` so the gate chain runs it; and it uses the existing shakeout lib (`launchArgs`, `waitForApp`, `bindPaneAsUser`, `settled`, `waitForExpression`).

## prerequisites

- sprint-06 (speed keys, committed `1a1122ae`) and sprint-08 (expand key, committed `9d233c41`).

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `WORKING_AGREEMENT.md` — build commands; gates live under `harness/shakeout/` and register in `package.json`.
- `harness/shakeout/stream_follows_bottom.ts` — the gate pattern: `electron.launch`, `firstWindow`, `waitForApp`, `bindPaneAsUser`, `win.evaluate(...)` for DOM/store reads, `win.keyboard.press("Meta+,")`, `settled`, a verdict line, exit 0/1.
- `harness/shakeout/dialogs.ts` — presses `Meta+,`, reads the settings dialog, asserts a settings change end-to-end; the closest precedent for a settings-asserting gate.
- `harness/shakeout/editor_chips.ts` — reads `globalThis.__substrateEditor.getSnapshot()` from a gate; mirror it for `globalThis.__substrateSettings.getSnapshot()`.
- `harness/shakeout/lib/electron.ts` — `launchArgs`, `waitForApp`, `bindPaneAsUser`, `settled`, `waitForExpression`; how a gate opens the editor (if a helper exists) or press `Meta+Shift+E`.
- `web/app/state/settings.ts` — `globalThis.__substrateSettings` is the store (`KEY_SHARED = "__substrateSettings"`); `getSnapshot()` returns `revealRate`, `revealRateThinking`, `thinkingOpen`; `REVEAL_RATE_STEP` is 10 in App.tsx.
- `web/app/keymap.ts` — the chords: ⌘]/⌘[ (`reveal-rate`), ⌘T (`toggle-thinking`), inert when `ctx.editor`.
- `web/reveal/transcript/ThinkingCard.tsx` — the `<details>` whose `open` reflects the expanded state.
- `package.json` — the `gates:electron` / shakeout chain the new gate joins.

## signal contract

### Emits

- None new. The gate asserts existing behaviour; it drives `KEY_ROUTED` by pressing the chords but adds no tag.

### Consumes

- `harness/shakeout/`, `globalThis.__substrateSettings`, the keymap, `ThinkingCard`.

### Invariants

- The gate presses real keys through Playwright (`win.keyboard.press`), not synthetic `windowKey` calls; it exercises the whole App key path.
- It asserts the live store (`globalThis.__substrateSettings.getSnapshot()`), not a re-implementation of the step.
- It is deterministic: the step is a fixed 10, the clamp floor is 0, and no assertion depends on reveal timing or a live model.
- It leaves the app as it found it (no persisted drift that breaks a later gate): it runs in the isolated gate profile (`launchArgs`), which already sandboxes `localStorage`.

## artifact contract

### Files created

- `harness/shakeout/reveal_keys.ts` — the gate.

### Files modified

- `package.json` — register `reveal_keys` in the shakeout/`gates:electron` chain, in the same shape as the neighbouring gates.

### Content assertions

- The gate reads `globalThis.__substrateSettings.getSnapshot()` and asserts `revealRate` ±10 on ⌘]/⌘[, `revealRateThinking` ±10 on ⌘⇧]/⌘⇧[, the 0 floor, the editor-inert case, and `thinkingOpen` toggling on ⌘T with the `<details>` open.
- The gate exits 0 on success and 1 with a named reason on any failed assertion (the pattern in `stream_follows_bottom.ts`).
- `package.json` lists `reveal_keys` in the gate chain.

### Command exit codes

- `npx tsx harness/shakeout/reveal_keys.ts` exits 0.
- `npm run typecheck` exits 0 (the gate typechecks).
- `npm run lint` exits 0.

## observation contract

### Driving steps

- Launch Electron (`launchArgs`), bind pane 1 as a user, press each chord with `win.keyboard.press`, read `globalThis.__substrateSettings.getSnapshot()` between presses, and read the thinking row's `<details>` `open` attribute. For the thinking row, send a deterministic turn (or inject a `ModelThinking` frame via `window.__vm.get(1)`) so a thinking row exists to expand.

### Expected state

- Each chord moves exactly the field the sprint defined, by the step, clamped; the editor makes the brackets inert; ⌘T flips `thinkingOpen` and opens the rows.

## done criteria

A registered Electron gate presses ⌘]/⌘[/⌘⇧]/⌘⇧[/⌘T in the real app and asserts the live settings store and the thinking rows' `<details>`, exits 0, typecheck and lint green.

## notes

- **Zero comments, zero new docstrings** beyond the SPDX header and a short top-of-file purpose line in the style the other gates use (they carry a brief header comment describing the gate — match that one block; add no inline narration). Grep your diff for stray `//` and remove any beyond the header and SPDX.
- Scope guard: this gate covers the store-changing keys only (speed, expand). The reveal-timing behaviour (timeline ordering, the three policies, pause/jump-to-live) is a separate gate — do NOT attempt it here; those need an injected live stream and timing assertions.
- Press the brackets as `win.keyboard.press("Meta+]")`, `"Meta+["`, `"Meta+Shift+]"`, `"Meta+Shift+["`, and `"Meta+t"`. Confirm Playwright sends the physical code so the keymap's `ev.code` read matches; if a shifted bracket does not register as `BracketRight`/`BracketLeft`, report it (the keymap reads by code for exactly this reason).
- Do NOT run the full gate chain or the 3-version matrix; run your gate alone (`npx tsx harness/shakeout/reveal_keys.ts`) plus `npm run typecheck` and `npm run lint`. Report each exit code.
- The gate must be deterministic and not flaky: assert the store after `settled(win)`, and do not assert on reveal timing.

## self-review checklist

- [ ] Scope names one verifiable property: the store-changing keys move the store, end-to-end, in the real app.
- [ ] `context_files` names the gate pattern, the store hook, and the keymap.
- [ ] Emits honest (none new).
- [ ] Artifact contract gradable; the store assertions and the exit behaviour are concrete.
- [ ] Observation contract present; the gate drives real keys and reads the live store.
- [ ] Scope held to the store-changing keys; the reveal-timing gate is separate.
