# Sprint 647 — `language_view` folds the recorded profiles instead of re-profiling (kernel)

```yaml
---
id: 647
status: dropped
phase: connection refactor stage P
pass_kind: functional
repo: ../substrate
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-04-sprint-plan-r1.md (stage P, card 647; TARGET language stage §5 step 3)
---
```

## scope

`language_view.py` (120 lines) calls `language_lines`, which reads the whole record with blobs resolved and re-profiles every text, composed prompts included: 128.5 s on the 370 MB dev record (2026-12-02). Rewrite it as a fold: read the record raw (`resolve_blobs=False`) and fold `LanguageProfile`, `LanguageDrift`, `SessionChanged` and `UserMessage` into the same `lanes`, `shifts`, `changes`, `warmup`, `last_seq` and `lines` (restricted to the user, model and relation streams) it returns today. `language_lines` is no longer imported by the view; it stays for the CLI export.

Verifiable property: on fixture records (written by the test, never copied from a user store), the fold's output equals the old view's output for the user, model and relation streams, with `window` values compared only on turns recorded after 645.

## prerequisites

- 646.

## context_files

- `../sdd-kit-3/AGENTS.md`.
- `../substrate/process/WORKING_AGREEMENT.md`; `../substrate/process/BLACKBOARD.md`.
- `../substrate/src/substrate/session/language_view.py`, `language_lines.py`, `structs.py`.
- `../substrate/tests/language/test_language_view_313.py`.
- `web/reveal/language_lens.ts` (`:203–253`) and `web/app/LanguageLens.tsx`: what the lens reads.

## signal contract

### Emits

None new; the view reads frames, it does not write.

### Invariants

- The view's output shape is unchanged.
- `language_lines` and the CLI export are unchanged.

## artifact contract

### Files modified

- `../substrate/src/substrate/session/language_view.py`
- `../substrate/tests/language/test_language_view_313.py`

### Content assertions

- `language_view.py` does not import `language_lines`.
- The test holds the equality case on two fixture records, one with pre-645 frames (window null) and one with post-646 frames.

### Command exit codes

- `uv run python -m pytest tests/language -q` (in `../substrate`) returns 0.

## observation contract

### Driving steps

- Time `GET /api/session/<id>/language` in the dev app on the dev record `s_71722d3e…` before and after, with 648 landed or not.

### Expected

- The answer arrives in under one second; the lens draws the same lanes (compare the lens's draw signals before and after in the window trace).

## done criteria

The language view costs one raw read and a fold; the 559 MB record answers in under one second with lanes equal to today's (stage P's done condition, with 648).

## self-review checklist

- [x] One verifiable property.
- [x] Context includes the lens's reads.
- [x] Observation contract present.
- [x] Two files, one concept.
