# Sprint 643 — the workspace watch walks with the find's ignore rules

```yaml
---
id: 643
status: pending
phase: connection refactor stage P
pass_kind: functional
plan: process/planning/2026-12-04-connection-architecture-refactor/BREAKDOWN-2026-12-04-sprint-plan-r1.md (stage P, card 643; SEQUENCE r3 stage P, "_workspace_snapshot excludes generated directories")
---
```

## scope

`_workspace_snapshot` (`server.py:3486–3510`) walks the whole workspace with `.git` the only exclusion and stops at `WATCH_MAX_FILES` (20,000). In this repository `node_modules/` alone passes the cap, so the walk stops before it reaches `web/` and a change under `web/` never fires a watch frame. The find and search walker, `_workspace_files` (`:2441`), already leaves out what the workspace's ignore files name, through `_ignore_rules`. Two walkers over one workspace disagree on what the workspace holds.

Make `_workspace_snapshot` apply the same `_ignore_rules` per folder as `_workspace_files`, keeping its `.git` exclusion, its symlink handling, its `WRITE_TEMP_PREFIX` skip and its cap. Reuse `_ignore_rules`; do not write a second parser.

Verifiable property: on a fixture git workspace with a `.gitignore` naming `node_modules/` and 20,001 files under `node_modules/`, a change to `web/a.ts` produces a watch change and the snapshot's `truncated` is false. In this repository the snapshot holds `web/reveal.ts`.

## prerequisites

- none.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries and tail.
- `server.py`: `_workspace_snapshot` and `_workspace_changes` (`:3478–3530`), `_workspace_files` and `_ignore_rules` (`:2441` and the helper's definition), the watch handler (`:5178–5226`).
- The existing tests of the watch and of find (`grep -ln "files/watch\|_workspace_files\|_workspace_snapshot" tests/`).

## signal contract

### Emits

None new. The daemon's watch record line (`:5197`) carries `files` and `truncated` as before.

### Invariants

- One ignore-rule implementation in `server.py`.
- `.git` stays excluded whether or not an ignore file names it.

## artifact contract

### Files modified

- `server.py`

### Files created

- `tests/test_workspace_snapshot_ignore.py`

### Content assertions

- `_workspace_snapshot` calls `_ignore_rules`.
- The test file holds: the 20,001-file `node_modules/` case above; a nested `.gitignore` case; a case with no ignore file, where the result equals today's walk.

### Command exit codes

- `uv run --project ../substrate python -m pytest tests/test_workspace_snapshot_ignore.py -q -p no:cacheprovider` returns 0.
- `uv run --project ../substrate python scripts/check_complexity.py` returns 0 (no baseline entry added).
- `npm run test:py` returns 0 (once at the close).

## observation contract

### Driving steps

- `npm run build`; open the dev app on a session whose workspace is this repository; open the editor's tree; `touch web/reveal.ts`.

### Expected

- The daemon's watch line for the session reads `truncated: false`.
- The tree's diff re-read fires within one second of the touch (the editor's re-read signals in the window trace).

## done criteria

The watch sees `web/` in this repository, and the watch and the find agree on what the workspace holds.

## notes

Showing the watch's `truncated` in the tree (FileTree's watch listener at `FileTree.tsx:91–96` ignores the ready frame) is a separate concept in a separate file. It is card 662, added to stage P after this card; recorded on `BLACKBOARD.md`.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers both walkers.
- [x] No new tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
