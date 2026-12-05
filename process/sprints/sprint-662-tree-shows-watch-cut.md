# Sprint 662 — the editor's tree shows when the workspace watch stopped at its cap

```yaml
---
id: 662
status: dropped
phase: connection refactor stage P
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-04-sprint-plan-r1.md (card 662)
---
```

## scope

The watch's ready frame carries `{files, truncated}` (`server.py:5199`); FileTree's watch listener (`web/app/editor/FileTree.tsx:91–96`) treats every message as a change and never reads `truncated`, so a workspace past 20,000 watched files looks fully watched. Read the ready frame and, when `truncated` is true, draw a line under the tree in the same style as the find's cut line (`:206`, `data-tree-find-cut`): "changes past the first N files are not watched". Copy follows the tone canon in `WORKING_AGREEMENT.md`. Verifiable property: a fixture workspace with 20,001 unignored files shows the line; one with 10 does not.

## prerequisites

- 643.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries and tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-04-connection-architecture-design-and-boundary-r2.md` and `SEQUENCE-2026-12-04-connection-architecture-refactor-r3.md`.
- `web/app/editor/FileTree.tsx`; `server.py` watch handler (`:5178–5226`).
- Design canon per `WORKING_AGREEMENT.md` (hard rule 8).

## signal contract

### Emits

- The editor's existing tree signals; if no tag says the watch is cut, propose `PAYLOAD_FIELD_PROPOSED` on the tree's draw tag (`watch_truncated`) and ratify it in this card.

### Invariants

- No tag is used that `web/vm/signals/versions/current.json` does not hold.
- No status compared to a string literal.

## artifact contract

### Files created or modified

- `web/app/editor/FileTree.tsx` (modified)
- `harness/shakeout/editor_watch_cut.ts` (created), chained into `gates:electron` in `package.json` only if the chain's owner list allows; otherwise run by hand and named in the Signal Report.

### Command exit codes

- `npm run build` returns 0.
- `npm run gates:electron` returns 0.

## observation contract

- `npx tsx harness/shakeout/editor_watch_cut.ts`: the fixture with 20,001 files shows `[data-tree-watch-cut]`; the 10-file fixture does not.

## done criteria

A cut watch is visible in the tree.

## self-review checklist

- [x] One verifiable property.
- [x] Context files named.
- [x] Emits from the locked vocabulary only.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
