# Sprint 714 — functional

```yaml
---
id: 714
status: pending
phase: connection refactor stage 5
pass_kind: list and find in the service host
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-05-sprint-plan-r3.md (stage 5, written 2026-12-05 from sequence r8)
---
```

## scope

- 713.

## prerequisites

Move `/files` (the tree listing: ignore rules, `.gitignore` handling, depth, ordering, the git status dots the editor draws) and the quick-open find, with the daemon's exact answers. If the daemon shells to `git`, the service host does the same with `child_process.execFile` and the same arguments (read them), with a deadline. Verifiable property: card 652's list and find cases byte-equal; `editor_tree`, `editor_tree_find`, `editor_quick_open`, `editor_dots`, `editor_dots_repositories` pass with no daemon request for these routes.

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

- 713.

### Command exit codes

- `npm run build` exits 0; the card's parity test exits 0 with every case of card 652's characterization for its routes run against both the daemon and the service host; - `electron/service_host/files.ts`, `harness/file_service_parity.ts`; the forwarding table line.

## observation contract

- The parity table (route, case, daemon answer hash, service-host answer hash); the editor gates named above, and a probe showing no daemon request for the moved routes while the editor uses them (card 697's relay).

## done criteria

`npm run test:file-parity` and the five editor gates exit 0.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the daemon routes, card 652 and both hosts.
- [x] Existing tags; emit_site moves proposed.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] One concept (one route group).
