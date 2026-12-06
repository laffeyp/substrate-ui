# Sprint 709 — the transcript stops following the bottom only on the person's input

```yaml
---
id: 709
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, found by card 708)
---
```

## scope

Card 708 caught a W1 open (37,606 envelopes) that never drew its last row: every envelope folded, but 2 ms after a 419-row commit at seq 12,010 the transcript wrote `TRANSCRIPT_SCROLLED {cause: user, at_bottom: false, following: false}` with no wheel or key input, follow-bottom dropped, and windowing never mounted the final rows (scroller 53,531 px from the bottom; evidence `runs/packaged/sprint-708/w1open-evidence.log`, trace kept at `/var/folders/zy/6l9pgpls6fz1wmkf6m_5ct8m0000gn/T/electron-shakeout-state-2JivIW`). `web/reveal/transcript/useScrollAnchor.ts` reads a `scroll` event it did not write as the person's. A layout change (rows mounting, spacer resizing, scroll anchoring by the browser) also moves `scrollTop`.

Change the release rule: following ends only after the person's input on the scroller — `wheel`, a scrolling key (PageUp, ArrowUp, Home and the like) while it has focus, or a pointer drag (scrollbar or content) — followed by the scroll it causes; any other scroll leaves following as it was, and the anchor re-pins to the bottom while following. `TRANSCRIPT_SCROLLED`'s `cause` stays truthful. `harness/shakeout/transcript_follow.ts` sets `scrollTop` as if the person scrolled: make it send a real wheel (Playwright `mouse.wheel`) where it means the person.

Verifiable property: a unit spec in which `scrollTop` moves without input during commits keeps following; a wheel up releases it; a planted fault (the old rule) fails the spec. `transcript_follow.ts` and `long_session_open.ts` (or the W1 gate) pass; `gate:baselines`' W1 open draws its last row 10 of 10 with 0 `TRANSCRIPT_SCROLLED` not following.

## prerequisites

- 708.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `BLACKBOARD.md` entries for cards 676, 708; `web/reveal/transcript/useScrollAnchor.ts`, `web/reveal/transcript/Transcript.tsx` whole; `harness/shakeout/transcript_follow.ts`, `stream_follows_bottom.ts`, `long_session_open.ts`; the `sdd.ts` comment card 708 names on follow loss in long sessions.

## signal contract

### Emits

- `TRANSCRIPT_SCROLLED` at the same points, with `cause` true to the input.

### Invariants

- No tag outside the vocabulary; no status compared as a bare string; the shipped CSP stays enforced.

## artifact contract

### Files created or modified

- `web/reveal/transcript/useScrollAnchor.ts` (modified); a unit spec (created); `harness/shakeout/transcript_follow.ts` (real wheel).

### Command exit codes

- `npm run build`, `npm run test:unit`, `transcript_follow.ts`, `stream_follows_bottom.ts`, `long_session_open.ts`, then `npm run gate:baselines` once: exit 0, W1 10 of 10.

## observation contract

- The spec's cases; W1's draw count and `TRANSCRIPT_SCROLLED` count from the baselines run.

## done criteria

A long session opened from a link always shows its end, and the person's scroll still stops the follow.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the anchor, the transcript and the follow gates.
- [x] Existing tag.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept.
