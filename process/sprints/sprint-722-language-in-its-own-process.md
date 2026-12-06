# Sprint 722 — the language computation runs in its own process

```yaml
---
id: 722
status: pending
phase: connection refactor stage 7
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 7, written 2026-12-06 from sequence r10)
---
```

## scope

`GET /api/session/<id>/language` computes the view in the daemon's interpreter (`server.py` `_session_language` and the kernel's `language_view.py`, `language_lines.py`); while it runs (19 s on card 663's record, 128–235 s on real ones) it holds the interpreter lock and every other request in every window slows (card 663's switch-on run: a watch open 800 ms against about 100, a turn 1,124 ms against 305). The design is decided (BLACKBOARD 2026-12-06): the daemon runs the same computation in a child process — `subprocess` with `sys.executable` (the bundled interpreter in the packaged app), a small module entry that loads the record and calls the existing function, the answer as JSON on stdout, read by the waiting daemon thread without holding the lock. The single-flight (card 648) and the cache key stay as they are: one child per (session, record size). The child is killed on daemon shutdown (the sweep, card 699) and when its record's flight is abandoned; a child that fails answers what the in-process failure answered (read it). The answer bytes are unchanged.

Verifiable property: card 654's `/language` characterization and card 663's route answers are byte-equal before and after; during a switch-on computation, other daemon requests answer within their idle time plus 50 ms (measure: a loop of cheap requests, e.g. `GET /api/session/<id>`, timed before and during); quitting during a computation takes under 3 s with no child left.

## prerequisites

- Stage 5 closed.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail (the 2026-12-06 stage-7 decision binds this card).
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-06-connection-architecture-design-and-boundary-r8.md` and `SEQUENCE-2026-12-06-connection-architecture-refactor-r10.md` (stage 7); `runs/packaged/stage-7-measure/` (the measurements).
- `server.py` (`_session_language`, `_LanguageFlights`, the shutdown sweep); `../substrate/src/substrate/session/language_view.py`, `language_lines.py`; `tests/test_reread_endpoints_characterization.py` (card 654), `tests/test_session_language_single_flight.py`, `tests/test_language_route_168.py`; `harness/shakeout/language_load.ts`; `scripts/fetch-python-runtime.sh` (what the bundle carries).

## signal contract

### Emits

- The language route's existing tags at the same points.

### Invariants

- Answers byte-equal; no tag outside the vocabulary; no status compared as a bare string.

## artifact contract

### Files created or modified

- `server.py` and one new module for the child's entry (name it, beside `server.py` or in the kernel if the function lives there); a test `tests/test_language_in_child_722.py`.

### Command exit codes

- `uv run --project ../substrate python -m pytest tests/test_language_in_child_722.py tests/test_reread_endpoints_characterization.py tests/test_session_language_single_flight.py tests/test_language_route_168.py -q`, ruff, mypy, complexity: exit 0. The Supervisor runs `gate:language-load` (switch on and off) and `gate:budget` after the card.

## observation contract

- The other-request latency before and during a computation, in process and in the child; the quit time with a computation running; a planted in-process computation fails the latency check.

## done criteria

The language view's cost no longer slows anything else the daemon does.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the route, the kernel function, the tests and the bundle.
- [x] Existing tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept.
