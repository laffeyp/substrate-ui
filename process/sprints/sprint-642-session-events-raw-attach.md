# Sprint 642 — the session stream attaches raw and leaves `PromptComposed` unredeemed

```yaml
---
id: 642
status: pending
phase: connection refactor stage P
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-04-sprint-plan-r1.md (stage P, card 642; SEQUENCE r3 stage P, "_session_events attaches raw and redeems every kind except PromptComposed")
---
```

## scope

`_session_events` attaches with `api.attach(record_root, resolve_blobs=True)` (`server.py:6036`), so every blob stub on the record is read from the blob store and sent in full. On the 559 MB installed record, 581 `PromptComposed` frames hold 500 M characters of `text` and `system`, all blobbed (`../2026-11-30-connection-architecture/TARGET-2026-12-02-connection-architecture-language-stage.md`, the cost table), and the window does not draw them.

Change the attach to `resolve_blobs=False` and redeem each envelope's payload with `api.resolve_blob_payload(payload, record_root)` (kernel `kernel/log/record.py:392`) for every kind except `PromptComposed`, whose stub is sent as the record holds it: `{"$blob": "sha256:<hex>", "bytes": n}`. Before writing the check, list every reader of `PromptComposed` payloads in the window (`grep -rn PromptComposed web/ --include` over `.ts` and `.tsx`, tests excluded) and confirm each tolerates a stub; any that reads `text` or `system` is named in the Signal Report and handled in this card (the reader shows the byte count, not the text) or the card rescopes per `AGENTS.md`.

Verifiable property: on a fixture record with one blobbed `PromptComposed` and one blobbed `ModelReply`, the stream sends the `ModelReply` payload in full and the `PromptComposed` payload as its stub; every other frame is byte-identical to today's stream.

## prerequisites

- none. Lands before card 651 (the Golden Master is captured after this change).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries and tail.
- `server.py`: `_session_events` (`:5985–6100`).
- `../substrate/src/substrate/kernel/log/record.py`: `resolve_blob_payload` and `_is_blob_stub` (`:380–420`).
- `../substrate/src/substrate/kernel/log/live.py`: `attach` (`:123`).
- Every window file that reads a `PromptComposed` payload, from the grep in scope.

## signal contract

### Emits

None new. No window tag changes meaning.

### Invariants

- The kind name is compared through the kernel's kind constant, not a string literal.
- A missing or corrupt blob for any redeemed kind still raises, as `resolve_blob_payload` does today.
- The vocabulary file is not modified.

## artifact contract

### Files modified

- `server.py`

### Files created

- `tests/test_session_events_raw.py`

### Content assertions

- `server.py`'s `_session_events` calls `api.attach(record_root, resolve_blobs=False)`.
- `tests/test_session_events_raw.py` asserts: the `PromptComposed` frame carries a `$blob` stub; the `ModelReply` frame carries its full text; all other frames equal the `resolve_blobs=True` stream's frames.

### Command exit codes

- `uv run --project ../substrate python -m pytest tests/test_session_events_raw.py -q -p no:cacheprovider` returns 0.
- `uv run --project ../substrate ruff check . && uv run --project ../substrate ruff format --check .` returns 0.
- `npm run test:unit` returns 0.
- `npm run test:py` returns 0 (once at the card's close).

## observation contract

### Driving steps

- `npm run build`, then `npm run gates:electron`.
- Open a session in the dev app whose record holds a blobbed `PromptComposed`; open the transcript.

### Expected

- `gates:electron` exits 0.
- The window trace shows `STREAM_ATTACHED` and the transcript's draw signals as before; no `PromptComposed` reader throws (no new entry in the window's error signals).

## done criteria

The stream no longer reads or sends composed-prompt text; every frame the window draws arrives as before.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the kernel's blob API and every reader of the kind.
- [x] No new tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept (a reader fix, if needed, rescopes the card).
