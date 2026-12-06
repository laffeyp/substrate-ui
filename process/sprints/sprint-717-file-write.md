# Sprint 717 — functional

```yaml
---
id: 717
status: pending
phase: connection refactor stage 5
pass_kind: write in the service host
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 5, written 2026-12-05 from sequence r8)
---
```

## scope

- 716, 718 (card 718 edits the service host's dispatch in `files.ts`).

Also, the stage's loose ends (card 713): `connection_budget`, `four_windows_load`, `fanout_and_polls` and `write_rate` count `FILE_READ`, `FILE_LINES_READ`, `FILE_BYTES_READ` (and after 714–717 the list, diff, search and write tags) from `server.jsonl` only; make them read `main.jsonl` too, as card 713 did for the editor gates. And `harness/shakeout/editor_large_text.ts` (outside the chain) fails expecting a lines view for a 28 MB file that sprint 471 opens in the code editor: run it on the commit before card 713 to show whether it was already failing, then retarget it to what the app does or retire it with that evidence, and say which.

## prerequisites

Move the write route (PUT `/file` with `base_sha256`: the 409 on a stale base, atomic write, encodings kept, new files, the `FileWritten` envelope the daemon appends to the session record, if it does: read whether the write route writes to the record; if it does, the service host asks the daemon to append that envelope through one narrow daemon route, and the card says so). Verifiable property: card 652's write cases byte-equal, the record's envelopes unchanged (`npm run golden-master`, `workspace_files_signals`); `editor_save`, `editor_save_on_send`, `editor_editing`, `editor_unsaved_per_pane` pass with no daemon file write.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail (the 2026-12-05 entry settling the twelve open questions binds stage 5's search card).
- `process/planning/2026-12-04-connection-architecture-refactor/RESEARCH-2026-12-05-connection-architecture-design-and-boundary-r6.md` ("Two kinds of host process", "The standard implementation") and `SEQUENCE-2026-12-05-connection-architecture-refactor-r8.md` (stage 5).
- `server.py`: the file routes and `_session_files_watch` (grep `/files`, `/file`, `/lines`, `/bytes`, `/diff`, `/search`, `/replace`, `/find`); `tests/test_file_routes_characterization.py` (card 652) whole.
- `electron/service_host/main.ts`, `electron/window_host/main.ts`, `electron/window_host/requests.ts`, `electron/main.ts` (links), `web/vm/window_link.ts`, `web/vm/route_family.ts`.

## signal contract

### Emits

- Existing file tags (`FILES_LISTED`, `FILE_READ`, `FILES_SEARCHED`, `FILES_WATCH_*`, `FILE_WRITTEN` and their kin), written by the service host through the trace instead of the daemon, same names and payloads; an `emit_site` change is a typed proposal and a vocabulary patch bump in this card.

### Invariants

- Behaviour preserved (TECHNIQUES.md #43): every answer byte-equal to the daemon's for the same request, error statuses and texts included.
- No tag outside the vocabulary; no status compared as a bare string; the shipped CSP stays enforced.

## artifact contract

### Files created or modified

- 716, 718 (card 718 edits the service host's dispatch in `files.ts`).

### Command exit codes

- `npm run build` exits 0; the card's parity test exits 0 with every case of card 652's characterization for its routes run against both the daemon and the service host; - `electron/service_host/files.ts`, `harness/file_service_parity.ts`; `server.py` only if the record needs the narrow append route.

## observation contract

- The parity table (route, case, daemon answer hash, service-host answer hash); the editor gates named above, and a probe showing no daemon request for the moved routes while the editor uses them (card 697's relay).

## done criteria

`npm run test:file-parity`, `npm run golden-master`, `workspace_files_signals` and the four editor gates exit 0.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the daemon routes, card 652 and both hosts.
- [x] Existing tags; emit_site moves proposed.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept (one route group).
