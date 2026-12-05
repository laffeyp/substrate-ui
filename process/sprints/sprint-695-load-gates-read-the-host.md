# Sprint 695 — the load gates read requests where they now run

```yaml
---
id: 695
status: pending
phase: connection refactor stage 4
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, added after card 688)
---
```

## scope

Cards 657, 664, 669, 670 and 671's gates judge requests from Chromium's network events (Playwright `request`/`response`). After cards 681, 687 and 688 the controller's requests and record streams run in the window host, so those gates no longer see them; after 690 and 691 the editor's will not either. A gate that cannot see the requests can pass without the claim being true.

Give the shared drivers (`harness/shakeout/lib/window_load.ts`) one request tracker that reads both sides: the page's network events, for what still runs there, and the client-level calls card 688 measured in `controls_load.ts` (a wrapper on the client's `fetchJson`, `streamRecord`, `streamRecordByPath`, and on `daemonFetch` and `daemonEvents`, reported through `exposeFunction`). Each request carries its sender, method, path, send time, first answer and settle time, and its pending age on a miss. Retarget each of the five gates to that tracker. Their bounds, steps and verdicts do not change. Every gate must still fail today for its stated reason where the pool still binds it, or say plainly which part now passes and why.

Verifiable property: with a request planted to hang in the host (a route held by a relay, as in card 661's prototype), each gate reports it pending by name; and `controls_load.ts` uses the same tracker.

## prerequisites

- 688 (built). Runs beside 689 to 691 only if the drivers are not edited by them; otherwise after 691.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `harness/shakeout/lib/window_load.ts`, `harness/shakeout/controls_load.ts` (card 688's client-level tracker), and the five gates: `connection_budget.ts`, `four_windows_load.ts`, `write_rate.ts`, `fanout_and_polls.ts`, `signin_load.ts`.
- `web/vm/electron_client.ts`, `web/vm/daemon.ts`.

## signal contract

### Emits

None.

### Invariants

- No gate's bound, step or verdict rule changes.

## artifact contract

### Files created or modified

- `harness/shakeout/lib/window_load.ts` (modified): the tracker; the five gates and `controls_load.ts` (modified) to use it.

### Command exit codes

- Each of the six gates runs to a verdict; the planted hang is named pending in each.

## observation contract

- Each gate's output before and after, side by side, in the Signal Report.

## done criteria

Every load gate sees every request the window makes, wherever it runs.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the drivers and the six gates.
- [x] No tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept across shared drivers and their gates (a chain the Supervisor accepts as one concept).
