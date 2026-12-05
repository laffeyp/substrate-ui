# Sprint 663 — the language view under real load, round 2: a second request during a computation, and the lens-open triggers

```yaml
---
id: 663
status: pending
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/INVENTORY-2026-12-05-window-connections.md (gap C15; card 665)
round: 2
supersedes: process/sprints/sprint-663-language-load-gate.md (unchanged, pending)
---
```

## scope

Round 1 writes the large record, measures `/language` on and off, and loads the window with five streaming panes and an editor while the first request computes. Card 665's inventory found two triggers it does not drive. Add them to the same gate, `npm run gate:language-load`, and keep round 1's parts and bounds.

1. **A turn ends in the large pane while its first request is computing.** `refreshLanguage` runs after every `Returned` and `Park` (`session_controller.ts:2074`), and `loadLanguage` (`:797-808`) has no in-flight guard: it numbers the request and drops a stale answer, nothing more. A turn that ends during a 10 s or longer computation sends a second `GET .../language`. The record has grown, so the daemon's single flight of card 648, keyed by session and record size, computes it separately. In the gate: with the switch on and the first request computing, send a message in the large pane whose turn ends at once (the deterministic driver), and record how many `/language` requests the pane holds, each one's age, and whether the second finished before the first.
2. **The lens-open triggers.** `MetaView.tsx:44` (`pickLens`, the Language lens) and `/language open` (`session_controller.ts:1360`) each call `refreshLanguage`, 200 ms debounced. With the switch on and the first request computing, open the lens and run `/language open`. Record the requests they add.

Both run in the loaded shape of round 1 (five other streaming panes, an editor open). With the switch off, the gate asserts these triggers add no request that holds a connection longer than 100 ms (the route answers the empty view without reading the record). Verifiable property: with the switch on the gate reports the number of `/language` requests held by the large pane at the peak (two or more when item 1 holds), and at least one editor read or pane attach pending behind them, as round 1 requires; with the switch off every request settles within 5 s. It still exits 1 today with the switch on and 0 with `LANGUAGE_LOAD_SWITCH=off`, and passes at stage 7, where the window host folds language and the window sends no `/language` after frames.

## prerequisites

- 657 (the streaming-pane and editor drivers), 654, 665.
- 663 round 1 built.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/INVENTORY-2026-12-05-window-connections.md` (whole) and `SEQUENCE-2026-12-05-connection-architecture-refactor-r5.md`.
- `process/sprints/sprint-663-language-load-gate.md`.
- `harness/shakeout/language_load.ts` (from round 1) and `harness/shakeout/lib/`.
- `web/vm/session_controller.ts` (`refreshLanguage`, `loadLanguage`, the `Returned` and `Park` case, the `/language` slash command); `web/app/MetaView.tsx` (`pickLens`); `web/app/LanguageLens.tsx`.
- `server.py` `_session_language`, `_LanguageFlights`; `tests/test_session_language_single_flight.py`.

## signal contract

### Emits

None new. Reads the window's language and stream tags.

### Consumes

- The files named under context_files.

### Invariants

- No tag outside `web/vm/signals/versions/current.json`.
- Nothing read from or written to `~/.substrate*`.
- Round 1's measurements and exit codes do not change.

## artifact contract

### Files created

- None.

### Files modified

- `harness/shakeout/language_load.ts`: the two triggers and the per-pane request count.

### Content assertions

- The gate prints the peak count of `/language` requests held by the large pane, with each one's age.
- `npx eslint harness/shakeout/language_load.ts` and `npx tsc -p harness --noEmit` exit 0.

### Command exit codes

- `npm run gate:language-load` exits 1 today with the switch on, naming the requests that waited behind `/language`; with `LANGUAGE_LOAD_SWITCH=off` it exits 0.

## observation contract

### UI driving steps

- Round 1's, then: send a short message in the large pane while the first request computes; open the Language lens; type `/language open` and Enter.

### Expected log substrings

- The gate's lines: `/language` requests held by the large pane at the peak, and each one's age.

### Expected runtime signals

- The language lens's draw signals with the switch on and off, as round 1.

### Expected screenshot / visual state

- None beyond round 1's.

## done criteria

The language gate also loads the second request a turn's end sends during a computation and the lens-open triggers, so stage 7's fold is proved against every trigger the window has.

## notes

- This round is a new file; 663 round 1 stays as written.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the triggers and the route.
- [x] No new tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One file changed; one concept.
