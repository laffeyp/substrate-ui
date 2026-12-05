# Sprint 641 — the session stream ends for a caught-up reattach to an ended session

```yaml
---
id: 641
status: pending
phase: connection refactor stage P
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-04-sprint-plan-r1.md (stage P, card 641; SEQUENCE r3 stage P, first bullet after npm ci)
---
```

## scope

`_session_events` in `server.py` (the loop at `:6036–6085`) ends a stream only when a batch's last frame is a `RunFinalised` with `seq > since_seq`. A client that reattaches with `since_seq` at or past the record's final `RunFinalised` gets an empty backlog, so no batch ever ends on that frame, and the stream stays open on keep-alives until the client hangs up. Each such stream holds one of Chromium's six per-origin connection slots.

The current behaviour is deliberate for one case. The comment at `:6066–6074` keeps a stream open past an old `RunFinalised` so that a client following a resumed session (ended, then parked by `turn_sync`, with the run continuing on the same record) receives the next turn. The fix keeps that case. It ends the stream when the record's last frame is a `RunFinalised` at or before `since_seq` **and** the session's manifest status says the session is ended, not parked or running. Before writing the condition, read how `turn_sync` changes the status on resume and which status names the registry uses (`../substrate/src/substrate/session/registry.py`), and compare against the status vocabulary, not string literals (the hook `status-literals`).

Verifiable property: a reattach to an ended session with `since_seq` equal to its final `RunFinalised` seq receives `event: end` and closes. A reattach with the same cursor to a session that was resumed and is parked stays open and receives the next turn's frames. A stream that sees a `RunFinalised` past the cursor still ends as it does today.

## prerequisites

- none.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries and tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-04-connection-architecture-design-and-boundary-r2.md` ("Confirmed unchanged", "Per-pane record streams").
- `server.py`: `_session_events` (`:5985–6100`) and its routing.
- `../substrate/src/substrate/session/registry.py`: the manifest status and `turn_sync`'s resume path.
- `web/vm/session_controller.ts`: `attachStream` (`:1612–1626`) and `handleStreamError` (`:1636–1645`), to confirm the controller treats `end` as final.
- The existing tests that exercise `/api/session/<id>/events` (`grep -ln "/events" tests/`).

## signal contract

### Emits

None new. The window's `STREAM_CLOSED` fires on `end` as it does today (`web/vm/signals/versions/current.json`); the card changes when the daemon sends `end`, not what the window emits.

### Invariants

- The vocabulary file is not modified.
- No status is compared to a string literal.
- A stream that receives a `RunFinalised` past its cursor ends exactly as before.

## artifact contract

### Files modified

- `server.py`

### Files created

- `tests/test_session_events_end.py`

### Content assertions

- `tests/test_session_events_end.py` holds three tests: ended session, caught-up cursor, stream ends; resumed-then-parked session, same cursor, stream stays open and delivers a frame appended after attach; fresh cursor before the final `RunFinalised`, stream delivers the backlog and ends.
- The docstring and the comment at the end-rule in `_session_events` state the new condition.

### Command exit codes

- `uv run --project ../substrate python -m pytest tests/test_session_events_end.py -q -p no:cacheprovider` returns 0.
- `uv run --project ../substrate ruff check . && uv run --project ../substrate ruff format --check .` returns 0.
- `npm run test:py` returns 0 (run once at the card's close).

## observation contract

### Driving steps

- Start the dev server against a store holding one ended session and one resumed-and-parked session (fixtures written by the test, never copied from `~/.substrate*`).
- `curl -N "http://127.0.0.1:<port>/api/session/<ended>/events?since_seq=<final RunFinalised seq>"` with a 5 s `--max-time`.
- The same against the parked session.

### Expected

- The ended session's curl prints `event: end` and exits 0 before the timeout.
- The parked session's curl prints keep-alives or frames and is cut by `--max-time` (exit 28).

## done criteria

A caught-up reattach to an ended session closes with `end`; a resumed session's follower still stays open; the three tests pass.

## notes

Stage 1's Golden Master (card 651) is captured after this card and 642 land, because both change what the stream sends.

## self-review checklist

- [x] Scope names one verifiable property.
- [x] `context_files` covers the kernel's status source.
- [x] No new tags.
- [x] Assertions and commands are runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
