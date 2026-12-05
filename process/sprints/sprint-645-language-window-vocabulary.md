# Sprint 645 — `LanguageProfile` gains the trailing window (kernel vocabulary)

```yaml
---
id: 645
status: pending
phase: connection refactor stage P
pass_kind: docs
repo: ../substrate
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-04-sprint-plan-r1.md (stage P, card 645; TARGET-2026-12-02-connection-architecture-language-stage.md §5 step 1)
---
```

## scope

The language lens draws lanes whose points need each text's trailing-window measures, which `language_view` gets today by re-profiling every text on the record (`../substrate/src/substrate/session/language_lines.py`). `LanguageProfile` (`../substrate/src/substrate/session/structs.py:220`) does not carry them. Ratify two `PAYLOAD_FIELD_PROPOSED` entries in the kernel's session vocabulary and the struct:

- `window: dict[str, float | int] | None` on `LanguageProfile`: the trailing-window measures of the stream's latest texts back to `WINDOW_WORDS`, plus `window_words` and `window_texts`; set on `user` and `model` streams, `None` on `relation` and `composed`.
- the `window_lsm` keys inside a relation profile's `measures`: the language-style matching of the two streams' trailing windows.

The version moves from the vocabulary's newest (§ AI, v0.24, at the time of writing; use the next free version when the card runs) to the next, with a new section in `process/signals/session-vocabulary.md` amending § W.2, and an entry in `process/signals/proposals.json`. Records written before the bump read `window: null`; the field has a default so old frames decode.

Verifiable property: a `LanguageProfile` frame from a pre-bump fixture decodes with `window is None`; one built with a window round-trips through msgspec.

## prerequisites

- none. Starts from the kernel's `main` after the other session's uncommitted moves land, in its own worktree.

## context_files

- `../sdd-kit-3/AGENTS.md`, `../sdd-kit-3/grammar/PRINCIPLES.md` (the proposal kinds).
- `../substrate/process/WORKING_AGREEMENT.md`; `../substrate/process/BLACKBOARD.md` decision entries and tail.
- `../substrate/process/signals/session-vocabulary.md` § W (`:407–470`) and the newest section.
- `../substrate/src/substrate/session/structs.py` (`:215–245`).
- `../substrate/src/substrate/session/language_lines.py` (how the window is computed today).
- `process/planning/2026-11-30-connection-architecture/TARGET-2026-12-02-connection-architecture-language-stage.md` §4.

## signal contract

### Emits

None at runtime this card. The vocabulary change is the artifact.

### Invariants

- No existing field changes type or meaning.
- Old records decode.

## artifact contract

### Files modified

- `../substrate/process/signals/session-vocabulary.md`
- `../substrate/src/substrate/session/structs.py`

### Content assertions

- The new vocabulary section names both proposals as `PAYLOAD_FIELD_PROPOSED`, cites § W.2, and states the decode rule for old records.
- `LanguageProfile` has `window: dict[str, float | int] | None = None`.

### Command exit codes

- `uv run python -m pytest tests/language -q` (in `../substrate`) returns 0.
- `uv run mypy src/substrate/session/structs.py` (in `../substrate`) returns 0.

## done criteria

The vocabulary and the struct carry the window; nothing writes it yet.

## self-review checklist

- [x] One verifiable property.
- [x] Proposal kinds from PRINCIPLES.md.
- [x] Commands runnable.
- [x] Two files, one concept.
