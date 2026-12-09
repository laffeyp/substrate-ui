---
id: 03
status: closed
phase: 1
pass_kind: functional
---

## scope

Give the viewer the dial. Today the reveal rate (`revealRate`) and step unit (`revealUnit`) sit in `web/app/state/settings.ts` with defaults and no way to change them, and reply and reasoning reveal at the same rate. Add the settings-panel control for the reveal rate and the step unit, and a separate rate for reasoning, so a viewer can make a reply appear a word a second, instantly, or anywhere between, and set the reasoning's rate on its own. The reveal hook (`reveal_text.ts`) already receives a `revealKey` that begins with the row's role (`model` for a reply, `thinking` for reasoning); use that to pick `revealRate` for a reply row and the new `revealRateThinking` for a reasoning row. The control lives in the settings dialog beside the existing theme, type-size, tool-view and terminal-typography controls, and writes through `settings.ts` to `localStorage` only — never the server, never the record. Done when: the settings panel shows a reveal-rate control, a step-unit control, and a separate reasoning-rate control; changing them changes how reply and reasoning reveal; the values persist across reload; and `npm run typecheck`, `npm run test:unit`, `npm run lint`, `npm run build` exit 0.

## prerequisites

- U2 (the reveal reads `revealRate`/`revealUnit` from settings; committed)

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `WORKING_AGREEMENT.md` — build commands, the canonical home registry, the settings store.
- `web/app/state/settings.ts` — the store and its setters (`pickTheme`, `stepFont`, `pickToolView`, `setTerminalType`, `readSaved`, `save`). Add `revealRateThinking` with a default, extend `readSaved`/`save`, and add setters for the reveal fields in the same shape as the existing ones.
- `web/app/Dialogs.tsx` — where the settings controls render (theme chips, font stepper, tool-view, terminal typography). Add the reveal controls here, matching the existing control style.
- `web/reveal/transcript/reveal_text.ts` — `useRevealedText(text, revealKey)`; today it reads `revealRate`/`revealUnit`. Change it to pick the rate by the role prefix of `revealKey` (`model` → `revealRate`, `thinking` → `revealRateThinking`); the unit stays shared unless the design calls for a separate one.
- `web/reveal/transcript/Row.tsx` — confirms `revealKey` is `role:sessionId:seq`, so the role prefix is available to the hook. Do not change the key.
- `process/planning/2026-09-14-flat-design-parity/PLAN-2026-09-14-r2-flat-design-parity.md` — the design canon for the settings panel's flat look (hard rule 8).
- `../substrate/process/planning/2026-12-07-streaming-model-output/PLAN-2026-12-07-streaming-model-output-r2.md` — the design; the dial is presentation-only and the rate never reaches the record.
- `web/reveal/__tests__/` and `web/app/__tests__/` — the spec style for settings persistence.

## signal contract

### Emits

- None. The dial is presentation; it emits no signal and adds no vocabulary tag.

### Consumes

- `web/app/state/settings.ts`, `web/app/Dialogs.tsx`, `web/reveal/transcript/reveal_text.ts`.

### Invariants

- Every reveal setting is `localStorage`-only; nothing is sent to the server or written to the record.
- A reply row reveals at `revealRate`, a reasoning row at `revealRateThinking`; the hook selects by the `revealKey` role prefix.
- The reveal pure function (`advanceReveal`) is unchanged; only which rate feeds it changes.
- A rate of 0 still means reveal-at-once (U2's rule).

## artifact contract

### Files created

- A spec under `web/app/__tests__/` or `web/reveal/__tests__/` for the new setting's persistence and the role-based rate selection.

### Files modified

- `web/app/state/settings.ts` — `revealRateThinking` field + default; `readSaved`/`save` carry the reveal fields; setters for the reveal rate, unit, and reasoning rate.
- `web/app/Dialogs.tsx` — the reveal-rate, step-unit, and reasoning-rate controls.
- `web/reveal/transcript/reveal_text.ts` — select the rate by the `revealKey` role prefix.

### Content assertions

- `settings.ts` carries `revealRate`, `revealUnit`, and `revealRateThinking`, all read in `readSaved` and written in `save`, with setters.
- `Dialogs.tsx` renders a control that calls those setters.
- `reveal_text.ts` reads `revealRateThinking` for a `thinking`-role key and `revealRate` for a `model`-role key.
- A spec asserts the new setting round-trips through `readSaved`/`save`, and that the hook (or a small helper it calls) selects the reasoning rate for a thinking key and the reply rate for a model key.

### Command exit codes

- `npm run typecheck` returns 0
- `npm run test:unit` returns 0
- `npm run lint` returns 0
- `npm run build` returns 0

## observation contract

### Driving steps

- The spec drives `settings.ts` (`readSaved`/`save`) and the rate-selection helper directly; the dialog wiring is checked by typecheck/build, and the visual control by a `gates:electron` run, deferred to the build-and-install chapter.

### Expected state

- After the control sets a rate, `settings.getSnapshot()` carries it and `localStorage` holds it across reload.
- A thinking-role key resolves to `revealRateThinking`; a model-role key to `revealRate`.

## done criteria

The settings panel carries a reveal-rate control, a step-unit control, and a separate reasoning-rate control; they change how reply and reasoning reveal, persist across reload, and the four gates are green.

## notes

- **Zero comments, zero new docstrings.** No `//`/`#` comment lines, no new doc blocks, in any file you touch. The code documents itself. SPDX headers and `eslint-disable -- reason` directives are the only exceptions. Leave existing comments unchanged. Grep your diffs and delete any comment you added.
- This card touches four files for one control (settings field + setters, the dialog UI, the hook's rate source, the spec); that is one coherent concept (the dial), the same kind of atomic UI change the project logs as a ≤2-file exception. Keep it to those; if it grows, stop and report.
- Match the existing settings controls' look and interaction in `Dialogs.tsx` (the design canon): the reveal controls read as one of the panel's rows, not a new visual language.
- The step unit: U2 supports char and word. Add sentence and chunk only if `advanceReveal` already supports them or a one-line addition does; otherwise offer char and word and note the limit. Do not rewrite `advanceReveal`'s math here.
- The rate's scale is words (or chars) per second; make the control's labels say what the number means, and include the instant end (0) and a slow end (around a word a second), so the viewer's "a word a second to blazingly fast" range is reachable.

## self-review checklist

- [ ] Scope names one verifiable property: the panel sets reply and reasoning reveal rates, persisted, localStorage-only.
- [ ] `context_files` includes the design canon (hard rule 8) and the settings store.
- [ ] Emits honest (none).
- [ ] Artifact contract gradable; the persistence + rate-selection spec is concrete.
- [ ] Observation contract present; the visual check deferred to gates:electron.
- [ ] One coherent concept across the four files; no unrelated change.
