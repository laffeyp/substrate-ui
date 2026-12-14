---
id: 218
card: the rest of O-32, and O-29's recent workspaces
status: closed
phase: 5
pass_kind: functional
---

# Sprint 218 — attachments, the session list and recent folders leave the daemon

## scope

Cards the rest of O-32, and O-29's recent workspaces of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

Three rules about sessions still sit in the daemon. They move, and the routes keep only the request and the answer.

- `daemon/sessions/attachments.py` to `orchestration/inputs/attachments.py`, whole, with `decode_any` and the sniff length from `daemon/text_forms.py`. The daemon's file routes import `decode_any` from there until hosts and workspace H-9 deletes their copy. Every line a model reads keeps every character. `ATTACH_BINARY_SNIFF` is read by `written_encoding` as well: it is defined once.
- `daemon/sessions/catalog.py` to `orchestration/registry/status_buckets.py`: the sessions by status, and `by_workspace(target, offset, limit)`, which is the body of `sessions_by_workspace` in `routes_catalog.py` below the parse of the query. Both take the manifests as an argument, not the `App` and not the registry: sprint 217 removes the registry, and these must not name it.
- `daemon/sessions/workspaces.py` to `orchestration/workspace/recent_workspaces.py`. `workspace` sits below `registry` in the layers contract, so `recent_workspaces` takes the session workspaces it merges as an argument and imports nothing from `registry/`. `canonical_workspace` and `is_per_session_sandbox` live here and `status_buckets` imports them.

With no session registry, the list is empty buckets, as it is today: the daemon makes that choice, since it alone has an optional registry. Two names in this code have no caller or a needless form: if `git grep` finds no caller of `_is_test_fixture_workspace`, delete it, and compile the sandbox pattern once at the top in place of the `global`. Imports inside functions go to the top.

Two notes of `except Exception` guard a list that could not fail in that way. Keep them unless the argument form makes the call they guard disappear.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprint 204 (`workspace/folder.py`, `state_folders.py`). Lands before sprint 217, which rewrites the calls in the same routes. Sprint 214, being built, edits `daemon/sessions/build.py` and `daemon/app_state.py`: leave both alone.

## context_files

- `sdd-kit-3/AGENTS.md`; `WORKING_AGREEMENT.md` (registry rows for attachments, the session list, workspaces, text forms)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.3, 1.4, 1.9, 3, O-29, O-32)
- `daemon/sessions/attachments.py`, `catalog.py`, `workspaces.py`, `routes_catalog.py`, `routes_open.py`, `routes_turn.py`, `daemon/text_forms.py`, `daemon/workspace/git.py`, `read.py`, `routes_write.py`
- `orchestration/workspace/folder.py`, `orchestration/registry/manifest.py`, `orchestration/state_folders.py`, `.importlinter`
- `web/views/transcript/sent_attachments.ts`, `electron/service_host/daemon_forms.ts`
- every test `git grep -lP 'attachments|list_sessions_snapshot|recent_workspaces|by-workspace|decode_any' -- tests` lists

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- The turn route emits what it emits today for attachments sent by reference.

## artifact contract

### Files created

- `orchestration/inputs/{__init__,attachments}.py`, `orchestration/registry/status_buckets.py`, `orchestration/workspace/recent_workspaces.py`.

### Files deleted

- `daemon/sessions/attachments.py`, `daemon/sessions/catalog.py`, `daemon/sessions/workspaces.py`. No shim.

### Files modified

- Their callers and tests, `daemon/text_forms.py`, `.importlinter` if a layer it lists as optional now exists, the registry rows. Comments in the two TypeScript files that name the old path name the new one.

### Content assertions

- `git grep -nP 'daemon[./]sessions[./](attachments|catalog|workspaces)\b' -- . ':(exclude)process' ':(exclude)_deprecated' ':(exclude)BLACKBOARD.md' ':(exclude)KIT_DIARY.md' ':(exclude)runs'` prints nothing.
- `git grep -nP 'SessionRegistry|\bApp\b' -- orchestration/inputs orchestration/registry/status_buckets.py orchestration/workspace` prints nothing.
- `git grep -nP 'ATTACH_BINARY_SNIFF =|def decode_any' -- '*.py'` prints one line each.
- A syntax-tree comparison of each moved function with the old text differs only in imports, the argument forms above and the two clean-ups.
- The count of test functions is the same before and after.

### Command exit codes

- `lint-imports`, ruff, mypy, `npm run signals`, `typecheck`, the six checkers; the changed tests and those `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.
- After `npm run build`, `controls_load` alone: 0.

## observation contract

Through a served daemon with a temporary state folder and the deterministic driver, before and after:
- one turn with each kind of attachment: a small file, one over 64 KB, one over 2 MB, a binary, an image, a UTF-16 and a Latin-1 file, a line range with and without its text, a folder with and without a listing, a missing file, an event; and one message whose files pass 256 KB together. Compare the attachment texts on the record.
- the session list, the by-workspace list for a folder, for the sessions folder and with an offset and limit, the recent workspaces before and after a folder is added.
- The bodies are equal but for ids and times.

## done criteria

A route that answers with attachments, the session list or the recent folders holds no rule about them.

## notes

A temporary state folder lies under a temporary path, which the recent list hides by rule: check the list with a folder that is not under one, such as one made inside the card's worktree and removed after.

## self-review checklist

- [x] Scope names one concept, the daemon's leftover rules about sessions.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command, a comparison or a count.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. Three moves of one kind with shared callers; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-attachments-and-session-lists -b card/attachments-and-session-lists modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/attachments-and-session-lists.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/attachments-and-session-lists/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. Attachments, with the decoding of any text, are orchestration/inputs/attachments.py; the sessions by status and by workspace are orchestration/registry/status_buckets.py; the recent folders are orchestration/workspace/recent_workspaces.py. Each takes the rows or manifests it reads as an argument and names no registry. A fixture-path test with no caller is deleted, and the guard round a call that no longer exists went with it. Thirteen kinds of attachment turn, the session list, the by-workspace list and the recent folders through a served daemon gave the same bytes before and after. controls_load passes. Rubber Duck Pass: TURN_ACCEPTED precedes the first event of the record, and UserMessage precedes PromptComposed; no pair missing, no order broken. Vocabulary gap, recorded: TURN_ACCEPTED counts the attachments sent by reference and does not say which or why. Checks pass on the merged tree; golden master passes with its records unchanged.
