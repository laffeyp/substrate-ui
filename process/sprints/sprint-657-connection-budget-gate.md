# Sprint 657 — end-to-end test: many sessions and two editors at once, failing today

```yaml
---
id: 657
status: closed
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-04-sprint-plan-r1.md (card 657)
---
```

## scope

The end-to-end test for the problem this refactor exists to fix. In the Electron shell, from source, on the deterministic driver: open six or more session panes, each attached to a session whose turn is running and streaming (a long streaming bash, as `harness/fixtures/golden_master` builds), and while they run open the editor in two panes on two workspaces and do in each what a person does: open files, scroll a large file (lines and bytes reads), run a workspace search, type and save, and let the file watch fire. Then send a new turn in a seventh session. Assert, each with a time bound and the request named on failure: every editor read and the search settle within 5 s; the save lands on disk; each watch change refreshes the tree within 2 s; the seventh session's reply streams in; ⌘Q quits within its baseline. Start from `process/planning/2026-11-30-connection-architecture/repro/repro_budget.cjs` for the measurement, and reuse the shakeout library (`harness/shakeout/lib/`) for driving panes and editors.

It fails today: the record streams hold Chromium's six per-origin connections, so editor requests queue behind them. The gate reports which requests stayed pending and how many streams were open. It runs as `npm run gate:budget`, expected to fail, outside `gates:electron` until milestone 1, when it must pass and joins the chain. Verifiable property: today it fails naming the pending editor requests with six or more streams open; with three session panes it passes.

## prerequisites

- none.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries and tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-04-connection-architecture-design-and-boundary-r2.md` and `SEQUENCE-2026-12-04-connection-architecture-refactor-r3.md`.
- `process/planning/2026-11-30-connection-architecture/repro/repro_budget.cjs`, `server_pool.py`.

## signal contract

### Emits

- Reads `STREAM_ATTACHED` ×6 and the editor's read tags.

### Invariants

- No tag is used that `web/vm/signals/versions/current.json` does not hold.
- No status compared to a string literal.

## artifact contract

### Files created or modified

- `harness/shakeout/connection_budget.ts` (created)
- `package.json` (modified: `gate:budget` script, not in `gates:electron` until milestone 1)

### Command exit codes

- `npm run build` returns 0.
- `npm run gates:electron` returns 0.
- `npm run gate:budget` exits 1 with the stated reason; with `BUDGET_PANES=5`, exits 0.

## observation contract

- As in command exit codes; the log names the pending request URL.

## done criteria

Milestone 1 has a test that turns green.

## self-review checklist

- [x] One verifiable property.
- [x] Context files named.
- [x] Emits from the locked vocabulary only.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
