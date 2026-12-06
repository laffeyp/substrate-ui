# Sprint 710 — a jump inside the transcript holds while it follows the bottom

```yaml
---
id: 710
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, found by the chain after card 709)
---
```

## scope

Card 709 made the transcript keep following the bottom through any scroll that is not the person's input, and re-pin. The first chain after it (`runs/packaged/milestone-1/gates_electron_final.log`) failed at `tool_output_formatted`: the gate reveals a tool card with `scrollIntoViewIfNeeded`, the transcript re-pins to the bottom, and the screenshot reads 0 ink pixels. The chain stops at its first failure, so the gates after it (find in the transcript, sequence selection, records, the meta inspector and others) did not run.

Two parts. (1) The app: every place the app itself moves a transcript scroller to show something (find's next match, a selected sequence, a records jump, a link that lands on a row, and any other; grep `web/` for `scrollIntoView`, `scrollTop =`, `scrollTo` reaching a transcript scroller) must release the follow first through one path (`web/reveal/follow_bottom.ts` `stopFollowing`, which `web/app/editor/EditorView.tsx:140` already uses, or a path the anchor hook owns), so the jump holds. State each site and whether it already did. (2) The harness: 9 gate files use `scrollIntoViewIfNeeded`; where it reveals transcript content as a person reading would, give them one helper in `harness/shakeout/lib/` that scrolls by the person's input (a wheel over the transcript until the element is in view) and use it. Where a gate reveals non-transcript content, leave it.

Verifiable property: `tool_output_formatted` passes; each app jump has a gate step that shows it holds while the pane was following (find, sequence selection at least); `transcript_follow.ts` still passes; then the Supervisor's full chain.

## prerequisites

- 709 (built).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `BLACKBOARD.md` entry for card 709; `web/reveal/transcript/useScrollAnchor.ts`, `web/reveal/follow_bottom.ts`, `web/reveal/transcript/Transcript.tsx`; every `web/` jump site the grep finds; the 9 gate files with `scrollIntoViewIfNeeded`; `harness/shakeout/transcript_follow.ts`.

## signal contract

### Emits

- Existing tags; `TRANSCRIPT_SCROLLED` with its true cause.

### Invariants

- No tag outside the vocabulary; no status compared as a bare string; the shipped CSP stays enforced.

## artifact contract

### Files created or modified

- The app jump sites that lacked the release; `harness/shakeout/lib/` (the helper); the gates that reveal transcript content.

### Command exit codes

- `npm run build`, `npm run test:unit`, each changed gate, `transcript_follow.ts`: exit 0.

## observation contract

- The list of jump sites and their state before and after; each changed gate's verdict.

## done criteria

What the app or the person scrolls to stays in view.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the anchor, the jump sites and the gates.
- [x] Existing tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept (jumps under follow).
