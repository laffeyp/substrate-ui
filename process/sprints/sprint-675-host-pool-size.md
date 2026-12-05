# Sprint 675 — each host's connection pool, sized from the measured load

```yaml
---
id: 675
status: pending
phase: connection refactor stage 4
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (added by sequence r6)
---
```

## scope

Design paper round 5, "How a host connects to the daemon", replaces opening a connection per request. Each host sends its requests through one keep-alive Node `http.Agent` with a fixed socket count, and retries a refused connect with backoff inside the request's deadline. This card sets the socket count from measurement and proves it holds.

1. **Measure.** With the window host serving every request (stage 4's method families moved), run the load gates 657 (both turn modes), 663, 664 and 669 to 673. Record, per window host and for the service host, the peak number of requests in flight at once and each request's wait in the host's queue.
2. **Set.** Each agent's socket count is twice the measured peak, rounded up to a power of two. The design paper's 128 bound is checked as a sum: every window host at four windows, plus the service host, at their counts, plus the streams the load holds, is under the daemon's queue of 128 (card 674). If it is not, the card reports the numbers and stops; that becomes a design decision, not a code change.
3. **Prove.** Under the same gates, no request waits in its host's queue longer than 50 ms. No connect is refused outside a daemon restart. The retries counted on the trace are zero in steady load.

Verifiable property: a table of measured peak, chosen count and maximum queue wait per host per gate, with the sum check, in the Signal Report and in `WORKING_AGREEMENT.md`'s bridge mapping for Node `http`.

## prerequisites

- Stage 4's method-family cards, the deadline card and the CSP card, built.
- 663, 664 r2, 669 to 673 built.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` (the Node 24.22.0 `http` bridge mapping); `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r5.md` ("How a host connects to the daemon") and `prototype/RESULTS.md`.
- `electron/window_host/requests.ts`, `electron/service_host/`, the load gates' files.

## signal contract

### Emits

The window host's existing `REQUEST_TIMED_OUT` and `REQUEST_CANCELLED` (vocabulary 0.77). A queue-wait or retry count, if it needs a tag, is a typed proposal in this card.

### Invariants

- No tag outside the locked vocabulary.

## artifact contract

### Files created or modified

- `electron/window_host/requests.ts` (modified): the agent's socket count.
- `WORKING_AGREEMENT.md` (modified): the measured table under the Node `http` bridge mapping.

### Command exit codes

- Each named gate runs to its verdict; the measured table is complete.

## observation contract

- Per host, per gate: peak in-flight, queue-wait p50/p99/max, refused connects, retries.

## done criteria

Every host's pool is sized from what real use puts on it, and no request in any window waits behind another window's work or for long behind its own.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the agent, the gates and the bound.
- [x] Tags from the vocabulary or a typed proposal.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
