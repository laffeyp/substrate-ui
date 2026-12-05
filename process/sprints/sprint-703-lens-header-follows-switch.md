# Sprint 703 — the language view's header follows its switch

```yaml
---
id: 703
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, added after card 701)
---
```

## scope

Card 701 found that after the language switch is turned off from the lens header, the header keeps reading "language on" until some other store change redraws it. `web/app/LanguageLens.tsx` reads the pane's `languageEnabled` as a snapshot and does not subscribe to the controller; `web/app/store.ts` redraws on `Object.is` changes to envelopes, topology or language, and flipping `languageEnabled` changes none of them. Earlier runs passed only when a late `/language` answer happened to redraw it. Make the header (and anything else that reads `languageEnabled`) redraw when the switch changes, through the store or a subscription, without a second source of truth.

Verifiable property: with a `/language` computation in flight (card 663's large record), turning the switch off from the header draws the off state within 500 ms; `npm run gate:language-load` with the switch on misses no lens step.

## prerequisites

- 701 (built).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `BLACKBOARD.md` tail, card 701's entry; `web/app/LanguageLens.tsx`, `web/app/store.ts`, `web/App.tsx` (`publish`), `web/vm/session_controller.ts` (`languageEnabled`, the PATCH); `harness/shakeout/language_load.ts`, `harness/shakeout/language_lens_*.ts`.

## signal contract

### Emits

- Existing lens draw tags at the same points.

### Invariants

- No tag outside the vocabulary; no status compared as a bare string.

## artifact contract

### Files created or modified

- `web/app/LanguageLens.tsx` and one of `web/app/store.ts` / `web/App.tsx` (modified).

### Command exit codes

- `npm run build`, `npm run test:unit`, the four `language_lens_*` gates, `npm run gate:language-load` (switch on and off) exit 0 on their lens steps.

## observation contract

- The time from the click to the off state drawn, with a computation in flight.

## done criteria

The header says what the switch is.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the lens, the store and the gate.
- [x] Existing tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
