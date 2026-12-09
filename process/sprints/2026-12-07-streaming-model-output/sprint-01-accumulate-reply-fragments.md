---
id: 01
status: closed
phase: 1
pass_kind: functional
---

## scope

Make the window accumulate `ModelReplyFragment` frames into the reply row as they arrive, so a reply's text appears while the model generates it. The kernel now writes `ModelReplyFragment` (chunk, offset, eof, turn_index, step) before each step's terminal `ModelReply`; `web/vm/envelope_kinds.gen.ts` has been regenerated to carry the kind (uncommitted in the tree — it lands with this sprint). In `web/vm/session_controller.ts`: add `[EnvelopeKind.ModelReplyFragment]: "rendered"` to the exhaustive `KIND_DISPOSITION` map (≈ line 70; tsc fails until it is classified), and add a `handleEnvelope` case for `ModelReplyFragment` that folds its `chunk` into a reply row keyed by `turn:step`, exactly as the `ModelThinking` case (≈ line 1948) folds thinking by `turn:step` with `r.text + chunk`. When the terminal `ModelReply` for that `turn:step` lands (the existing `ModelReply` case, ≈ line 1939), reconcile the row to `ModelReply.text` (the authoritative reply text). Done when: a turn's `ModelReplyFragment` frames grow the reply row live, the terminal `ModelReply` reconciles it, `npm run typecheck`, `npm run test:unit`, `npm run lint` and `npm run build` exit 0, and a new spec proves the accumulation and reconciliation.

## prerequisites

- none (the kernel side is committed in `../substrate`)

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `WORKING_AGREEMENT.md` — build commands (`npm run build`, `test:unit`, `typecheck`, `lint`), the canonical home registry, the vocabulary-parity discipline.
- `web/vm/session_controller.ts` — read `KIND_DISPOSITION` (≈60–115), the `ModelThinking` case (≈1948–1970: it keys by `turn:step` via `thinkingRowSeq` and grows the row `r.text + chunk`), the `ModelReply` case (≈1939), and the `ToolProgress` fold (≈2047–2066) for the accumulation pattern. The `ModelReplyFragment` fold mirrors `ModelThinking`'s, but into a reply row, reconciled to `ModelReply.text` at the terminal reply.
- `web/vm/envelope_kinds.gen.ts` — regenerated already; confirm it carries `ModelReplyFragment`. Do not hand-edit it; if stale, regenerate with `uv run --project ../substrate python scripts/gen_kinds.py`.
- `web/reveal/transcript/ModelReply.tsx` — how a reply row renders its text (the row the fold feeds).
- `../substrate/process/planning/2026-12-07-streaming-model-output/PLAN-2026-12-07-streaming-model-output-r2.md` — the design; U1 and the "immutable substrate" section (the fragments are the live view; `ModelReply.text` is authoritative and the window reconciles to it).
- `web/vm/__tests__/` or `web/reveal/__tests__/` — read two existing controller specs to match the test style (how they feed envelopes to the controller and read the transcript rows).

## signal contract

### Emits

- The window emits no kernel signals; it consumes the record. It may emit its own instrumentation signal if the existing controller folds do (match what the `ToolProgress`/`ModelThinking` folds emit, e.g. a `STREAM_ENVELOPE_APPENDED`-class tag from `web/vm/signals`); add no new substrate-ui vocabulary tag unless an existing fold's pattern requires it, and if so follow `web/vm/signals` discipline.

### Consumes

- `web/vm/session_controller.ts`, `web/vm/envelope_kinds.gen.ts`, `web/reveal/transcript/ModelReply.tsx`.

### Invariants

- `KIND_DISPOSITION` stays exhaustive (tsc enforces it).
- The terminal `ModelReply.text` is authoritative: after it lands, the reply row shows it, not a stale accumulation.
- `ModelThinking` handling is unchanged.
- No new substrate-ui signal-vocabulary tag unless the fold pattern already uses one.

## artifact contract

### Files created

- A controller spec under `web/vm/__tests__/` or `web/reveal/__tests__/` (match where controller specs live).

### Files modified

- `web/vm/session_controller.ts`
- `web/vm/envelope_kinds.gen.ts` (the already-regenerated file; it is committed as part of this sprint)

### Content assertions

- `session_controller.ts` contains `[EnvelopeKind.ModelReplyFragment]:` in `KIND_DISPOSITION` with `"rendered"`.
- `session_controller.ts` has a `handleEnvelope` branch for `ModelReplyFragment` that folds by `turn:step` into a reply row.
- `envelope_kinds.gen.ts` contains `ModelReplyFragment`.
- The spec feeds a `UserMessage`, two `ModelReplyFragment` frames (chunks "foo", "bar", same turn:step), then a terminal `ModelReply` (text "foobar"), and asserts the reply row reads "foo" then "foobar" (grows, then reconciles).

### Command exit codes

- `npm run typecheck` returns 0
- `npm run test:unit` returns 0
- `npm run lint` returns 0
- `npm run build` returns 0

## observation contract

### Driving steps

- The spec drives the controller with a scripted envelope stream (the controllers' specs do this in-process; no Electron needed).

### Expected state

- After the two fragments, the reply row's text is the concatenation ("foobar" minus the terminal, i.e. "foo"+"bar" as they arrive); after the terminal `ModelReply`, the row equals `ModelReply.text`.
- Exactly one reply row for the `turn:step`, not one per fragment.

## done criteria

The reply row grows as `ModelReplyFragment` frames arrive and reconciles to the terminal `ModelReply.text`, with the four gates green and a spec that proves it.

## notes

- **Zero comments, zero new docstrings.** No `#`/`//` comment lines and no new docstrings in any file you touch; the code documents itself. SPDX headers and `eslint-disable -- reason` directives (the repo requires the reason) are the only exceptions. Assert messages stay. Leave existing comments in a file as they are; add none.
- The regenerated `envelope_kinds.gen.ts` is already in the working tree; it does not typecheck until this sprint classifies the kind. That is expected — your first change (the `KIND_DISPOSITION` entry) fixes it.
- Mirror the `ModelThinking` fold precisely (key by `turn:step`, grow `r.text + chunk`); do not invent a different accumulation. The difference is only that the terminal `ModelReply` reconciles the reply row, where thinking has no terminal reconcile.
- A tool_use-step `ModelReply` may carry empty text; reconcile to whatever `ModelReply.text` is (empty is authoritative for that step).
- This is state logic in the controller plus a minimal render feed; the metered reveal and the dial are later sprints (U2, U3). Do not build the reveal animation here — just accumulate and reconcile.

## self-review checklist

- [ ] Scope names one verifiable property: fragments grow the reply row, terminal reconciles.
- [ ] `context_files` covers the controller, the generated kinds, the render, the design, the test style.
- [ ] Emits honest (consumes the record; no new tag unless the fold pattern uses one).
- [ ] Artifact contract gradable; the spec's grow-then-reconcile assertion is concrete.
- [ ] Observation contract present.
- [ ] ≤2 source files (controller + the generated file), one concept; the spec does not count.
