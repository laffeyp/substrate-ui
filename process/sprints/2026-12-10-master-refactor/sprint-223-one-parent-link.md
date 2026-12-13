---
id: 223
card: O-9
status: pending
phase: 5
pass_kind: functional
---

# Sprint 223 — one link from a child to its parent

## scope

Cards O-9 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

Three forms say the same thing today: a session's `composite_of`, the owner key of a held run in the run table, and `child_root` in a delegate's result. A reader that wants to know who started a run has to know which of the three to ask.

`ParentLink` is a frozen value in `orchestration/runs/run_record.py`. Read the master plan's noun table for what it holds, and section 1.2 of the orchestration plan. The child holds it: a session's manifest as `parent`, a held run in the run table, and a pair's reviewer. `runs/parent_links.py` reads it.

`RunRecord` comes in the same card: the record root, the starter, whether a person may write to it, and the parent link (master plan, section 4). A session's manifest and a held run each hold a record root and a parent of their own today. Each gives its `RunRecord`, and `runs/parent_links.py` and the two cascades read that, not the manifest or the held run. The one-shot application is the third kind the master plan names: give it one if its owner already knows the four facts, and say in the report if it does not. O-34's listing then reads the same type.

What is on disk and on the wire:
- The manifest's file keeps its key `composite_of`, the parent's session id. `main`'s program reads a manifest by the keys it knows and writes it back whole at each change of status (`session/registry.py`, `_update_manifest`), so a new key would be erased by one turn in an older app and the link lost for good. `registry/manifest.py` builds the `ParentLink` from that key and writes the key from the link, and nothing else in the program reads it. In memory the field is `parent`.
- A record's `SessionStarted` has `parent_session_id` and `parent_seq_at_call`, and the results of `delegate` and of `run_topology` have `child_root`, which `web/views/transcript/ToolCard.tsx` reads, and both tools' descriptions name it to the model. Records are not rewritten, and the vocabulary does not change: these fields are written as they are today, from the link.
- The routes answer the fields the page reads today (`web/app/App.tsx` reads them). The wire moves in stage 6 (O-34, DM27), not here.

So this card changes what the program holds, not what it says. Check 3.3's grep is for names in the program's own state: the recorded and served fields above are its exceptions, each named in the report.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprints 214, 217, 221 and 224, landed. Sprint 222 is being built beside this one and shares `daemon/app_state.py` with it: the link, the manifest, the delegate and the run table come first; the two cascades and the listings follow, once 222 has landed and `modular-refactor` is merged here. This card lands after it.

## context_files

- `sdd-kit-3/AGENTS.md`; `WORKING_AGREEMENT.md` (registry rows for the modules this card moves, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/PLAN-2026-12-10-master-refactor.md` (section 4's noun table, ruling 6)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (1.2, 3.3, O-3, O-9, O-34, 5.1 item 7)
- `orchestration/runs/`, `orchestration/registry/manifest.py`, `manifest_file.py`, `catalog.py`, `orchestration/delegation/`, `orchestration/session_runs/`, `orchestration/applications/pair_coding.py`, `orchestration/background_work.py`, `orchestration/session_ending.py`, `orchestration/opening/` or `daemon/sessions/build.py`
- `daemon/sessions/routes_*.py`, `web/app/App.tsx` (its use of the fields)
- every test `git grep -lP 'composite_of|child_root|stop_owner|owner=' -- tests` lists

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- `SessionStarted`, `TopologyRunStarted` and the delegate's `ToolResult` carry the bytes they carry today.

## artifact contract

### Files created

- `orchestration/runs/run_record.py` (`ParentLink` and `RunRecord`), `tests/orchestration/runs/test_run_record.py`, and a committed manifest, as today's program writes one for a child session, under `tests/orchestration/fixtures/`.

### Files modified

- The modules above, their tests, the registry rows.

### Content assertions

- `git grep -nP 'composite_of|child_root|owner: str' -- orchestration` prints only the read and the write of that key in `registry/manifest.py`, and the recorded or served fields the report names. `owner` in the agent library's `TaskTable` is not this program's.
- The committed manifest loads with its parent, its children and its place in the tree; saved again, it is the same file byte for byte.
- The count of test functions is not lower.

### Command exit codes

- `lint-imports`, ruff, mypy, `npm run signals`, the six checkers; the changed tests and those `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.
- After `npm run build`, `delegate_pane` alone: 0.

## observation contract

Through a served daemon with a temporary state folder and the deterministic driver, before and after:
- a delegate child, a grandchild, a fan-out, a pair, a build and a review; the children and runs routes of each parent, the cascade on end and on delete, the tree's size limit and depth limit.
- a state folder written by the old code, opened by the new: the same lists, and an end that reaches every descendant.
- Bodies, record kinds and payloads are equal but for ids and times.

## done criteria

One value says who started a run, and one module knows the key it is stored under.

## notes

The form on disk does not change, so an older app and this one read each other's folders. No check runs against the real state folder: the committed manifest stands for it.

## self-review checklist

- [x] Scope names one concept, the parent link.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command, a comparison or a count.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. One field's owner changes and its readers follow; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-one-parent-link -b card/one-parent-link modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/one-parent-link.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/one-parent-link/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.
