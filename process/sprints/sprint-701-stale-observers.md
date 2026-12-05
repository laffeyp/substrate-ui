# Sprint 701 — the language load gate and the fetch parity test match the code they check

```yaml
---
id: 701
status: pending
phase: connection refactor stage 4
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 4, added after card 675)
---
```

## scope

Two checks no longer match the code. (1) `harness/shakeout/language_load.ts` reads Chromium's network, which has carried no `/language` request since cards 681–691 ("0 /language request(s)"); retarget it onto card 695's tracker and card 697's daemon relay, keeping its bounds and steps. Its lens-off step passed in 1 of 4 runs: find that mechanism by reading and fix it. (2) `harness/fetch_json_parity.ts`'s check "a family with none" uses stub path `/slow`, which card 696 made family `other` (30 s); give the check a path in a family with no deadline (a turn POST path on the stub), so it tests what it names. Verifiable property: `npm run test:fetch-parity` 45/45; `npm run gate:language-load` with the switch on reports `/language` holding a request with what waited behind it (expected to fail until stage 7, per card 663), and with `LANGUAGE_LOAD_SWITCH=off` exits 0 in 3 runs of 3.

## prerequisites

- 675 (built).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md` ("Host pool size (sprint 675)"); `BLACKBOARD.md` tail, card 675's entry.
- `harness/shakeout/language_load.ts`, `harness/fetch_json_parity.ts`, `harness/shakeout/lib/window_load.ts`, `web/vm/route_family.ts`; card 663.

## signal contract

### Emits

None.

### Invariants

- No tag outside `web/vm/signals/versions/current.json`; no status or tag compared as a bare string.

## artifact contract

### Files created or modified

- `harness/shakeout/language_load.ts`, `harness/fetch_json_parity.ts` (modified).

### Command exit codes

- `npm run test:fetch-parity` exits 0; `LANGUAGE_LOAD_SWITCH=off npm run gate:language-load` exits 0.

## observation contract

- The language gate's request table on and off.

## done criteria

Every check reads what the app does now.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the code and the failing gate.
- [x] Emits from the locked vocabulary.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept.
