# Sprint 723 — a frame's fold costs the same at any record size

```yaml
---
id: 723
status: pending
phase: connection refactor stage 7
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 7, written 2026-12-06 from sequence r10)
---
```

## scope

Keypress p99 while a long session opens grows with the record: 10.3, 27.8, 43.7 ms at 37,606, 100,106 and 193,605 envelopes (bound 50; card 667's gate, `LONG_TURNS` 2500, 15000, 33700). `web/vm/session_controller.ts` `flushBatch` copies the whole record every frame (`rawEnvelopes.slice()`, `transcript.slice()`, spreads of `progressByCallId` and `resultByCallId`) so React sees new references, and `drainBatch` takes each envelope with `envelopeQueue.shift()`, which moves the whole queue. The design is decided (BLACKBOARD 2026-12-06): the arrays and maps stay append-only and shared, never copied per frame; the snapshot carries version numbers (`envelopesVersion`, `transcriptVersion`, and one per map) that change when they change, and every subscriber that compared references compares versions (find each: `web/app/store.ts`, `web/app/derive/`, `App.tsx`, the transcript, the lenses); the queue keeps a read index and compacts it in amortized constant time. Then profile one frame at 193,605 envelopes (Chromium's performance trace through Playwright's CDP session) and remove any other per-frame work that grows with the record, named with its trace evidence. Behaviour preserved: what each view shows, every signal and its payload.

Verifiable property: card 667's gate at the three sizes shows keypress p99 within 5 ms of each other and under 15 ms, worst frame under 25 ms; card 656's window trace and card 651's Golden Master unchanged; `npm run test:unit` passes.

## prerequisites

- Stage 5 closed. Runs beside 722 (722 runs no Electron).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail (the 2026-12-06 stage-7 decision binds this card).
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-06-connection-architecture-design-and-boundary-r8.md` and `SEQUENCE-2026-12-06-connection-architecture-refactor-r10.md` (stage 7); `runs/packaged/stage-7-measure/` (the measurements).
- `web/vm/session_controller.ts` whole; `web/app/store.ts`, `web/app/derive/` (each file), `web/App.tsx`, `web/reveal/transcript/Transcript.tsx`, `web/app/StreamLens.tsx`, `web/app/SideGraph.tsx`, `web/app/LanguageLens.tsx`; `harness/shakeout/drawing_thread_free.ts`, `harness/golden_master.ts`, `harness/shakeout/window_trace_characterization.ts`; the design canon `DESIGN.md` if present (hard rule 8).

## signal contract

### Emits

- Existing tags at the same points (`STREAM_BATCH_FOLDED`, `TRANSCRIPT_ROW_DRAWN` and the rest).

### Invariants

- What the window shows unchanged; no tag outside the vocabulary; no status compared as a bare string.

## artifact contract

### Files created or modified

- `web/vm/session_controller.ts` and the subscribers that compared references (named in the report; the change in each is the same: compare a version).

### Command exit codes

- `npm run build`, `npm run test:unit`, `npm run golden-master`, `npm run gate:window-trace`, `npx tsx harness/shakeout/drawing_thread_free.ts` at `LONG_TURNS` 2500, 15000 and 33700, `long_session_open`, `stream_follows_bottom`, `transcript_follow`: exit 0.

## observation contract

- The table of keypress p99, worst frame and fold time at the three sizes, before and after; the one-frame profile at 193,605 envelopes before and after.

## done criteria

A long session opens with typing as quick as a short one.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the controller and every subscriber.
- [x] Existing tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept (the per-frame cost), across the controller and its readers.
