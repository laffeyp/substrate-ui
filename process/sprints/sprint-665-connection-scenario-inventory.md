# Sprint 665 — inventory of every connection the window opens, and the gate that loads each

```yaml
---
id: 665
status: pending
phase: connection refactor stage 1
pass_kind: docs
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r2.md (stage 1, added 2026-12-05)
---
```

## scope

This refactor exists because the window's connection use was never tested under the load it meets in real use. The six-connection limit was found only when the app froze. Cards 657, 663 and 664 test the cases known now. This card finds the rest from the code.

List every request and stream the window can open: the 24 `daemonFetch` and 3 `daemonEvents` sites (`web/vm/daemon.ts` callers), the `SubstrateClient` methods (`fetchJson` call sites in `web/vm/session_controller.ts` and elsewhere, `streamRecord`, `streamRecordByPath`), and main's own requests (`electron/main.ts` `pollHealth`). For each, record five things:
- what triggers it (user action, frame arrival, timer, attach, window open);
- whether it is short or long-lived, and its measured or bounded duration on a large record;
- how many can be open at once per pane, per window and in total;
- which stage of this refactor moves it, or why it stays;
- which gate, if any, runs it while other connections are busy.

Every row whose last column is empty is a gap. For each gap, either name the existing card (657, 663, 664) whose scenario it joins, with the line added to that card's scope as a new round of the card, or write a new card.

Read the code, not this refactor's documents, for the inventory. The documents are the claim; the code is what runs. Where they disagree, say so in the table.

Verifiable property: every `daemonFetch`, `daemonEvents`, `fetchJson` and stream call site found by grep at the card's start is a row. No row's gate column is empty unless it names the card that fills it.

## prerequisites

- none. Runs beside 657.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r3.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r4.md`.
- `web/vm/daemon.ts`, `web/vm/client.ts`, `web/vm/session_controller.ts`, every caller of `daemonFetch` and `daemonEvents`, `electron/main.ts`.
- `package.json` (`gates:electron`) and the gates it chains.

## signal contract

### Emits

None.

### Invariants

- The inventory cites a file and line for every row.

## artifact contract

### Files created or modified

- `process/planning/2026-12-04-connection-architecture-refactor/INVENTORY-2026-12-05-window-connections.md` (created).
- New cards in `process/sprints/` for gaps no existing card covers (each its own file; this card's two-file count is the inventory and the first new card).

### Command exit codes

- A grep that counts the call sites at the card's start, and the inventory's row count; the two are equal.

## observation contract

- Not applicable: a docs card. Its gaps become observation cards.

## done criteria

Every way the window reaches the daemon is listed with its trigger, its lifetime, its concurrency and the gate that loads it, and every unloaded one has a card.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers every call site's module.
- [x] No tags.
- [x] Gradable by grep.
- [x] Docs card; observation contract not applicable.
- [x] Two files, one concept.
