# Sprint 691 — daemonEvents runs through the window's host

```yaml
---
id: 691
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, written 2026-12-05 from sequence r8)
---
```

## scope

`web/vm/daemon.ts` `daemonEvents` returns an `EventSource`-shaped object (`onmessage`, `onerror`, named-event listeners, `close`, `readyState`) fed by a stream on the window-level port; the window host opens the stream with `requests.ts`. Covers the two file watches and the sign-in pty stream (inventory E01–E03). Verifiable property: the editor's tree refreshes on a watch change and the sign-in card works end to end (`npm run gate:signin-load` and card 653's pty characterization), and a CDP probe sees no `EventSource` from the page.

## prerequisites

- 690.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` (the Electron and Node bridge mappings; the canonical home rows); `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r6.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r8.md` (stage 4); `INVENTORY-2026-12-05-window-connections.md` (the rows this card moves).
- Built in stage 3: `electron/main.ts`, `electron/preload.ts`, `electron/window_host/main.ts`, `electron/window_host/requests.ts`, `web/vm/electron_client.ts`, `web/vm/pane_registry.ts`, `web/reveal.ts`.
- `web/app/editor/FileTree.tsx`, `Search.tsx`, `web/reveal/transcript/AuthPromptCard.tsx`; `harness/shakeout/signin_load.ts`.

## signal contract

### Emits

- None new.

### Invariants

- No tag outside `web/vm/signals/versions/current.json`; a tag that gains its emit site leaves `unemitted.json` in the same card.
- No status compared to a string literal.
- What the window shows is unchanged; every moved request answers what it answered through Chromium.

## artifact contract

### Files created or modified

- `web/vm/daemon.ts` (modified); the window host's stream side if 690's does not already serve it (named in the report).

### Command exit codes

- `npm run build`, `npm run gate:window-trace`, `npm run gate:signin-load` (node turns, five panes) exit 0.

## observation contract

- The CDP probe; the tree refresh time; the sign-in echo times.

## done criteria

No stream opens from the page.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the inventory rows and stage 3's code.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept (a third named where the host's side needs it).
