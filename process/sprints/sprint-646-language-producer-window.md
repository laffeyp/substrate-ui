# Sprint 646 — the `language` producer writes the trailing window (kernel)

```yaml
---
id: 646
status: dropped
phase: connection refactor stage P
pass_kind: functional
repo: ../substrate
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-04-sprint-plan-r1.md (stage P, card 646; TARGET language stage §5 step 2)
---
```

## scope

`language_producer.py` (`../substrate/src/substrate/session/language_producer.py`, 141 lines) profiles a turn's texts and emits `LanguageProfile` frames. Make it build the two trailing windows from the session's earlier `UserMessage` and `ModelReply` texts (read with `api.read_range` as it reads the turn today; 8 K and 0.10 M characters in total on the largest measured record) and write `window` on `user` and `model` profiles and the `window_lsm` keys in `relation` measures, computed the way `language_lines.py` computes them today. Reuse `language_lines`' window functions; do not write a second implementation.

Verifiable property: on the characterization fixture (`tests/fixtures/characterization/language_producer.frames.json`), for every user and model text, the producer's `window` equals the window `language_lines` computes for the same text, key for key.

## prerequisites

- 645.

## context_files

- `../sdd-kit-3/AGENTS.md`.
- `../substrate/process/WORKING_AGREEMENT.md`; `../substrate/process/BLACKBOARD.md`.
- `../substrate/process/signals/session-vocabulary.md` § W and 645's section.
- `../substrate/src/substrate/session/language_producer.py`, `language_lines.py`, `structs.py`.
- `../substrate/tests/language/test_language_producer_310.py`, `tests/fixtures/characterization/language_producer.frames.json`.

## signal contract

### Emits

- `LanguageProfile` (stream, turn_index, source_seq, step, pairing, library, preprocessing, instrument_sha256, measures, window), per § W.1's order, unchanged otherwise.
- `LanguageDrift` as today.

### Invariants

- Measures other than `window_lsm` are unchanged on every fixture text.
- The producer reads nothing outside the session's own record.

## artifact contract

### Files modified

- `../substrate/src/substrate/session/language_producer.py`
- `../substrate/tests/language/test_language_producer_310.py`

### Content assertions

- The test asserts window equality against `language_lines` on every fixture text, and that the characterization pins' other fields are unchanged.

### Command exit codes

- `uv run python -m pytest tests/language -q` (in `../substrate`) returns 0.

## observation contract

### Driving steps

- Run a three-turn deterministic session in the dev app with language on; read its record.

### Expected

- Each turn's user and model `LanguageProfile` frames carry `window` with `window_words` and `window_texts`; each relation profile's measures hold the `window_lsm` keys; the turn's record order matches § W.5.

## done criteria

New turns record the window the lens needs.

## self-review checklist

- [x] One verifiable property.
- [x] Emits list uses vocabulary tags only.
- [x] Observation contract present.
- [x] Two files, one concept.
