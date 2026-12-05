# Sprint 700 — panes 7 and 8 show their input bar when turns run in the window

```yaml
---
id: 700
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, added after card 675)
---
```

## scope

`gate:signin-load` and `gate:controls-load` with turns from the window fail: `[data-pane="7"] textarea[data-input-bar]` (and pane 8) never becomes visible in 5 s. Same on the commit before card 675. Find whether the app fails to draw the bar (a pane past six, a layout, a state) or the gate asks for a pane the window never made; read the code and the window trace, then fix the cause. If the app is right and the gate wrong, fix the gate and say why. Verifiable property: both gates exit 0 with `SIGNIN_TURNS=window` and `CONTROLS_TURNS=window` (or their variables) at their default counts.

## prerequisites

- 675 (built).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` ("Host pool size (sprint 675)"); `BLACKBOARD.md` tail, card 675's entry.
- `harness/shakeout/signin_load.ts`, `controls_load.ts`, `lib/window_load.ts`; `web/App.tsx` and the pane grid; the input bar component.

## signal contract

### Emits

- Existing pane tags.

### Invariants

- No tag outside `web/vm/signals/versions/current.json`; no status or tag compared as a bare string.

## artifact contract

### Files created or modified

- Named in the Signal Report once the cause is known.

### Command exit codes

- Both gates in window-turn mode exit 0; both in node mode still exit 0.

## observation contract

- The window trace for panes 7 and 8; a screenshot of the grid.

## done criteria

Every pane a window opens can take a message.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the code and the failing gate.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept.
