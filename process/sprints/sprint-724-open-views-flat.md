# Sprint 724 — the views open on a long pane cost the same at any record size

```yaml
---
id: 724
status: pending
phase: connection refactor stage 7
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 7, found by card 723)
---
```

## scope

Card 723 made the controller's frame and the transcript cost the same at any record size, profiled with only the transcript mounted. The stream lens (`web/app/StreamLens.tsx`), the side graph (`SideGraph.tsx`), the editor's activity tab (`web/app/editor/LeftTabs.tsx`), its inspector (`Inspector.tsx`) and the editor's follow effect (`EditorView.tsx` `Follow`) re-derive over every envelope each time `envelopesVersion` changes. Measure each one open on a long focused pane while it streams, at 37,606, 100,106 and 193,605 envelopes (extend card 723's `harness/shakeout/fold_frame_profile.ts` and card 667's gate with a view to open), and make every one whose per-frame cost grows with the record incremental in the same way card 723 did: keep what was derived and fold only the envelopes added since the last version, or index it. What each view shows stays the same. Also the transcript's first mount (card 676): `rowIndex.sync` walks every row once on mount, and the view switch's worst frame is 10 ms at 37,606 envelopes but 33.4 ms at 193,605; make the mount cost independent of the record (extend the index from what the controller already holds, or in slices across frames), and give `RowIndex` a `totalHeight()` that `Transcript.tsx`'s `firstMountRange` uses instead of rebuilding it from the last window. Also remove `E401` from the file-level `noqa` in `runs/packaged/sprint-722/threshold.py` by splitting its imports (the line is in the committed evidence; a style rule has no reason to be suppressed).

Verifiable property: with each view open, one frame at 193,605 envelopes costs within 5 ms of the same frame at 37,606, and keypress p99 stays under 15 ms at all three sizes; card 656's window trace and card 651's Golden Master unchanged; the views' gates (`language_lens_*`, `side_graph_scroll`, `editor_inspector`, `editor_follow`, `editor_meta_pane`, `stream_follows_bottom`) pass.

## prerequisites

- 723 (built); 676 first (both use Electron).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` tail (cards 723 and 676).
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-06-connection-architecture-design-and-boundary-r8.md`, `SEQUENCE-2026-12-06-connection-architecture-refactor-r10.md` (stage 7).
- `web/vm/session_controller.ts`, `web/reveal/transcript/row_index.ts` (card 723's pattern); each view named above whole, and what it imports from `web/app/derive/` and `web/reveal/`; `harness/shakeout/fold_frame_profile.ts`, `drawing_thread_free.ts`; the design canon (hard rule 8).

## signal contract

### Emits

- Existing tags at the same points.

### Invariants

- What each view shows unchanged; no tag outside the vocabulary; no status compared as a bare string.

## artifact contract

### Files created or modified

- The views that grow and the derive modules they read (named in the report with the profile that shows each); the two harness files; `runs/packaged/sprint-722/threshold.py`.

### Command exit codes

- `npm run build`, `npm run test:unit`, `npm run golden-master`, `npm run gate:window-trace`, the profile per view at three sizes, and the views' gates: exit 0.

## observation contract

- The per-view frame cost and keypress p99 at three sizes, before and after.

## done criteria

Opening any view on a long session leaves typing as quick as on a short one.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers each view and card 723's method.
- [x] Existing tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept (per-frame cost of the open views).
