---
id: 223
card: O-9
status: closed
phase: 5
pass_kind: functional
---

# Sprint 223 — one link from a child to its parent

## scope

Cards O-9 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

Three forms say the same thing today: a session's `composite_of`, the owner key of a held run in the run table, and `child_root` in a delegate's result. A reader that wants to know who started a run has to know which of the three to ask.

`ParentLink` is a frozen value in `orchestration/runs/run_record.py`. Read the master plan's noun table for what it holds, and section 1.2 of the orchestration plan. The child holds it: a session's manifest as `parent`, a held run in the run table, and a pair's reviewer. `runs/parent_links.py` reads it.

`RunRecord` comes in the same card with the two facts something reads today: the record root and the parent link. A session's manifest gives its `RunRecord`, and `runs/parent_links.py` reads that, not the manifest. The other two facts of the master plan's noun, the starter and whether a person may write, come with O-34's listing, their first reader, and so does a held run's `RunRecord`: a field nothing reads is dead code, and the starter follows from the link.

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

## close

Closed 2026-12-13. One value says who started a run. ParentLink, in orchestration/runs/run_record.py, is what a child session's manifest holds as `parent`, what a pair's reviewer gets, and the key of the run table, where a session's composite_of, the table's owner string and the delegate's result each said it their own way. RunRecord holds a record root and that link; parent_links.py reads it.

The file on disk keeps its key composite_of, and registry/manifest.py alone reads and writes it, since an older app writes a manifest back with the keys it knows and would erase a new one. Four committed manifests, written by the old code, load with their parents and are written back byte for byte. Records and routes keep their fields too.

Changed from the card after review: the starter and whether a person may write have no reader yet, so they come with O-34, and so does a held run's RunRecord. A one-shot application knows its record root and not who started it; O-34 gives it a parent at its start.

Signal contract: no new tag; npm run signals passes at 0.86. Artifact contract: the card's search prints the manifest's two lines, the recorded or served child_root of delegate and run_topology, and two README lines; lint-imports 6 kept, ruff, mypy and the checkers pass; no baseline grew; 750 picked tests pass on the branch, 1 expected failure (O-18). Observation contract, through a served daemon before and after: a delegate child, a grandchild, a fan-out, a pair, a build, a review, the children and runs routes, the cascades on end and delete, the depth and size limits, and a state folder the old code wrote, opened by the new: all equal but for ids and times. delegate_pane exits 0.

Rubber Duck Pass. A root's SessionStarted names no parent; a delegate child's names the root, and a pair's reviewer the builder, each from its link. delegate answers child_root or child_roots, and a build and a review write TopologyRunStarted and TopologyRunEnded, with the bytes they had. The depth and size refusals read as before. No observation in the six categories. The recording evens out ids, times and token counts, so it cannot show a change in those; the committed manifests pin the link's key byte for byte. The checks passed on the merged tree here, and GitHub ran the whole Python suite on it (dbdeac8d) and passed.
