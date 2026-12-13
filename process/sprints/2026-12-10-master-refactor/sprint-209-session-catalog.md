---
id: 209
card: orchestration O-5
status: closed
pass_kind: functional
---

# Sprint 209 — the catalog of sessions leaves the registry, with one owner for each piece of its state

## scope

Cards orchestration O-5 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

The catalog of sessions leaves `registry.py`, and each piece of state in it gets one owner. Today `_SessionNameIndex` holds a reference back to `SessionRegistry` and reads and writes the registry's own fields through it, so nobody owns them.

Fields first, then the functions:
- `orchestration/registry/name_index.py`: an object that alone holds the name map, and alone writes `by-name.json` under its lock file. `_FlockedIndex`, `_flocked`, `NameCollision`, the rename, the lookup and the read of the file go with it.
- `orchestration/registry/record_status.py`: `_record_state`, `_scan_record_status` (and its second name, `scan_record_status`: one stays) and `_next_turn_index_from_record`. Functions of a record root; no state.
- `orchestration/registry/end_callbacks.py`: an object that alone holds the ordered list of callbacks and runs them (`_on_session_end`, `register_on_session_end`, `_stop_background_tasks`).
- `orchestration/registry/catalog.py`: an object that alone holds the manifest map and its write lock: the boot scan, create, get, list, `has_session_dir`, the removal of a manifest and its folder, and `_update_manifest`. It is given the name index and the end callbacks; it holds no reference to the registry.
- `orchestration/runs/parent_links.py`: `list_children` and `descendants`, functions over the manifests they are given. `runs/` is below `registry/`, so they read the two fields they need and import no manifest class. `composite_of` stays as it is until O-9.

`SessionRegistry` keeps its public methods for now and calls the new owners; O-8 replaces it. What stays behind in `registry.py` (manifest edits, turns, inputs, the interrupt and lock half of `delete`) uses the owners' public methods, never their private fields. `SessionRegistry._manifests`, `_by_name`, `_manifest_write_lock` and `_on_session_end` are gone: a test that reached into one asks the owner.

`catalog.create` makes a session's repository and worktree, and those git rules move to `orchestration/workspace/git_rules.py` in sprint 207, which is being built. Write the other four modules first. Merge `modular-refactor` when told that 207 has landed, then write `catalog.py`.

The order in which the locks are taken is part of the behaviour: state it before and after for `create`, `set_name`, `delete`, `_update_manifest` and `boot_scan`, and show that no pair is taken in both orders.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprint 205. `catalog.py` needs sprint 207.

## context_files

- `sdd-kit-3/AGENTS.md`, `WORKING_AGREEMENT.md` (registry rows for the session registry, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.2, 1.3, 2, 3, O-5 to O-9)
- `orchestration/session/registry.py`, `orchestration/registry/manifest.py`, `manifest_file.py`, `orchestration/runs/run_sequence.py`, `.importlinter`
- `daemon/app_state.py`, `daemon/sessions/catalog.py`, `orchestration/tools/listings.py`, every test under `tests/orchestration/registry/`

## signal contract

### Emits

None new. `STORE_SCANNED` carries the same payload for the same folder.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- `by-name.json` and every `manifest.json` hold the same bytes after the same calls.
- A second process that holds the lock file still blocks a rename.

## artifact contract

### Files created

- `orchestration/registry/{name_index,record_status,end_callbacks,catalog}.py`, `orchestration/runs/parent_links.py`.

### Files modified

- `orchestration/session/registry.py`, the importers and tests of what moved, `WORKING_AGREEMENT.md`.

### Content assertions

- `git grep -nE '_manifests|_by_name\b|_manifest_write_lock|_on_session_end\b' -- orchestration/session/registry.py daemon tests` prints nothing.
- `git grep -nE 'SessionRegistry|session\.registry' -- orchestration/registry orchestration/runs` prints nothing.
- Each new module names in its `WORKING_AGREEMENT.md` row the state it alone writes, or none.
- A script compares every function that moved whole with the old text by syntax tree. Report every difference; a method whose `self._reg.<field>` became its own field is listed as such.

### Command exit codes

- `lint-imports`, `mypy server.py daemon orchestration command_line`, `npm run signals`, the checkers (`check_file_size`, `check_names`, `check_private_imports`, `check_gate_index`, `check_complexity`, `check_dead_code`), and the tests `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.

## observation contract

- Through a served daemon with a temporary state folder: create three sessions, two of them parent and child; name one, refuse a taken name, rename, end the parent, delete both, restart the daemon over the folder. Statuses, bodies, `by-name.json`, the manifests and the tags `STORE_SCANNED` and `SESSION_CREATED` are the same before and after, but for ids, times and paths.
- The gates `naming_sessions` and `resume_after_two_ends` exit 0, each alone, after `npm run build`.
- No screen changes, so there is no screenshot.

## done criteria

The session list, the names, a record's status and the end callbacks each have one module and one owner, and none of them knows `SessionRegistry`.

## notes

A rewrite of who holds the state, and a move of everything else.

## self-review checklist

- [x] Scope names one concept, the catalog and its parts.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command or a comparison.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. One file becomes six; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-session-catalog -b card/session-catalog modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/session-catalog.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/session-catalog/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. SessionCatalog alone holds the manifests and their write lock, NameIndex alone the names and by-name.json, EndCallbacks alone the list of callbacks; none of them knows SessionRegistry. registry.py went from 1,285 lines to 902. The new code was read beside the old: the lock order is the same, manifest lock before the name file lock, turn lock before the manifest lock, and no pair is taken both ways. 19 steps through a served daemon, restart included, gave the same bytes before and after, with by-name.json and the manifests. One point of the card did not fit the code: the catalog is not given the end callbacks, because delete runs them after the turn lock is released; their call stays in registry.py until O-8. Rubber Duck Pass over the observed run: SERVER_STARTED, TRACE_OPENED, STORE_SCANNED, SESSION_CREATED, TURN_ACCEPTED, API_REFUSED for each refused request, SERVER_STOPPED with one session ended, then a restart whose STORE_SCANNED finds it ended; no pair missing, no order broken. Observation, vocabulary gap, as before this card: the pair-coding route makes two sessions and fires no SESSION_CREATED; deferred. Checks pass on the merged tree.
