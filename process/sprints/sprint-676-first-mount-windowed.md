# Sprint 676 — a transcript's first mount draws only the rows in view

```yaml
---
id: 676
status: pending
phase: connection refactor stage 7
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (added by sequence r7)
---
```

## scope

On a pane's first mount with no remembered viewport, `Transcript` draws every row and lets windowing take over on the next frame (`web/reveal/transcript/Transcript.tsx:250–257`: "On the first ever mount, with no remembered viewport, render every row, as before"). Card 667 measured that task blocking the drawing thread when a long session's pane is first shown: 474 ms at 37,606 envelopes, 2.0 s at 75k, 5.2 s at 150k, 8.4 s at 225k. Sprint 536's restore-the-scroll reason holds only for a remount with a remembered viewport, and that path already windows.

Make the first mount window from an estimate: the scroller's height, read once it exists, or the pane's height before then, with the pane's default stick-to-bottom position. Only the rows that estimate covers are drawn, with spacers for the rest. The windowed range corrects itself on the next frame as it does today.

The behaviour bar holds: the rows a person sees on first show, the scroll position (at the bottom), and every `TRANSCRIPT_ROW_DRAWN` for the rows in view are the same. Rows off screen are not drawn on the first frame. They are not drawn on the second frame today either, so no visible row changes.

Verifiable property: card 667's gate, with its view-switch block judged, shows no long task over 50 ms when the 37,606-envelope pane is first shown. Card 656's window trace is unchanged. The long-session gate (`long_session_open`) still draws the last row.

Measured since (2026-12-06, `runs/packaged/stage-7-measure/`): the view switch's longest task is 462 ms, 2.7 s and 6.6 s at 37,606, 100,106 and 193,605 envelopes; the card holds at all three sizes.

## prerequisites

- 667 (built), 656 (built).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` (the design canon rows); `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r6.md`; `SEQUENCE-2026-12-05-connection-architecture-refactor-r8.md`.
- `web/reveal/transcript/Transcript.tsx` whole; `computeVisibleRange` and its spec; sprint 529 and 536 notes on `BLACKBOARD.md`.
- `harness/shakeout/drawing_thread_free.ts`, `harness/shakeout/long_session_open.ts`, `harness/shakeout/window_trace_characterization.ts`.

## signal contract

### Emits

`TRANSCRIPT_ROW_DRAWN` for the rows in view, as today. No new tag.

### Invariants

- The rows in view on first show and the scroll position are unchanged.
- No tag outside the locked vocabulary.

## artifact contract

### Files created or modified

- `web/reveal/transcript/Transcript.tsx` (modified).
- `harness/shakeout/drawing_thread_free.ts` (modified): the view switch's longest task judged at 50 ms.

### Command exit codes

- `npm run gate:drawing-free` exits 0 with the view switch judged.
- `npm run gate:window-trace` exits 0.
- `npx tsx harness/shakeout/long_session_open.ts` exits 0.

## observation contract

- The view switch's longest task and the first frame's row count, before and after, at 37,606 and 150,105 envelopes.
- A screenshot of the pane on first show, before and after, compared by eye for the same rows at the bottom.

## done criteria

Showing a long session's pane for the first time takes one frame's work, not one row per envelope.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the transcript, its windowing and the gates that read it.
- [x] No new tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
