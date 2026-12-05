# Sprint 653 — characterization tests of the CLI sign-in pty routes

```yaml
---
id: 653
status: pending
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r2.md (card 653)
---
```

## scope

Pin the four pty routes (`_cli_pty_start_endpoint` `server.py:4473`, stream `:4484`, stdin `:4525`, close `:4536`) against a scripted child: a small script on `PATH` under the test's name that prints a prompt, echoes stdin and exits 0. Assert the start answer, the stream's base64 bytes and `exit` event, stdin delivery, and close. Verifiable property: the file passes today and a planted break in the stdin route fails it.

## prerequisites

- none.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries and tail.
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r3.md` and `SEQUENCE-2026-12-05-connection-architecture-refactor-r4.md`.
- `server.py` `:1720–1860`, `:4473–4545`; `web/reveal/transcript/AuthPromptCard.tsx`.

## signal contract

### Emits

None.

### Invariants

- No tag is used that `web/vm/signals/versions/current.json` does not hold.
- No status compared to a string literal.

## artifact contract

### Files created or modified

- `tests/test_pty_routes_characterization.py` (created)
- `tests/fixtures/fake_cli.py` (created)

### Command exit codes

- `uv run --project ../substrate python -m pytest tests/ -q -p no:cacheprovider` returns 0.
- `uv run --project ../substrate ruff check . && uv run --project ../substrate ruff format --check .` returns 0.

## observation contract

- Planted break in `_cli_pty_write`; the stdin case fails; revert.

## done criteria

Stage 6 can move sign-in and prove it unchanged.

## self-review checklist

- [x] One verifiable property.
- [x] Context files named.
- [x] Emits from the locked vocabulary only.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
