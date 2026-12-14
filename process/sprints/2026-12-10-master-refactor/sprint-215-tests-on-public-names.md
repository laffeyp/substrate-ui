---
id: 215
card: substrate tests 1-X6, 2-R6, 2-D11
status: closed
phase: 5
pass_kind: functional
---

# Sprint 215 — the program's tests use public names

## scope

Cards substrate tests 1-X6, 2-R6, 2-D11 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

A test that reaches into another module's private names breaks when that module is put right, and then says nothing about behaviour. The last of those in substrate-ui's Python tests go.

Cards 1-X6 and 2-R6. `scripts/baselines/private_imports.json` lists the substrate-ui test files that use a private name of a module, and how many times. For each: name what the test is after, then use a public name that gives it. Three ways, in this order:
- The public name exists: use it.
- The private name is a rule other code needs: it is public, so drop its underscore where it lives.
- The test plants a fault or waits for a moment between threads: use a seam (master ruling 11). `Runtime._resume_bootstrap` is patched in two files to hold a run before its loop starts. Substrate gives a public seam for that in `substrate.testing`, and orchestration's own seams are in `tests/orchestration/support/`.
A test may keep a private name only of the module it tests, in the same repository; name each one kept, and why. At the end the list has no substrate-ui test left but those.

Card 2-D11. `substrate/tests/agents/tools/test_inspect_record.py` skips when its record is missing or too small. It makes a record of its own, large enough to page, and the two skips become assertions.

No assertion is lost or weakened. A test that only checked a private name's existence goes, and you say so.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprints 210, 211 and 212, which rewrite or move several of these tests.

## context_files

- `sdd-kit-3/AGENTS.md`, `WORKING_AGREEMENT.md` in both repositories (registry rows for `tests/orchestration/support/`, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (X6, section 3's checks), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-2.md` (R6, D11), master ruling 11
- `scripts/check_private_imports.py`, `scripts/baselines/private_imports.json`, every substrate-ui test it lists
- `../substrate/src/substrate/testing.py`, `../substrate/docs/api.md`, `../substrate/src/substrate/kernel/runtime.py`, `../substrate/tests/agents/tools/test_inspect_record.py`

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified.
- No product module changes but for a name that loses its underscore, with its callers.

## artifact contract

### Files created

- None, unless a seam needs its own module under `tests/orchestration/support/`.

### Files modified

- The listed tests, `substrate.testing` and its `docs/api.md` entry if it gains a seam, `WORKING_AGREEMENT.md` in the repository that changes.

### Content assertions

- `python3 scripts/check_private_imports.py` passes with each fixed file's row gone.
- `git grep -nP '_resume_bootstrap|_flush_scheduled|_running_handles' -- tests` prints nothing in substrate-ui.
- `git grep -nP 'pytest\.skip' -- tests/agents/tools/test_inspect_record.py` prints nothing in substrate.
- Each seam is shown to bite: with the code it guards broken on purpose, its test fails.

### Command exit codes

- In both repositories `lint-imports`, ruff, mypy; `tests/test_public_api.py`; the changed tests with `-m "not realmodel"`; the six checkers: 0.

## observation contract

- Only tests change, so nothing is driven. For each test rewritten, the number of assertions before and after, and the result of the test on the code as it stands.

## done criteria

No substrate-ui Python test depends on a private name of a module it does not test, and no tool test skips for want of its own data.

## notes

The count to bring down is in `private_imports.json`. The product modules in it are other cards' work.

## self-review checklist

- [x] Scope names one concept, tests on public names.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command.
- [x] The observation contract says why nothing is driven.
- [ ] Two files or fewer: no. About fifteen tests change, each on its own; logged under hard rule 6.

## where to work

Two worktrees side by side, so that `../substrate` resolves to the card's own copy: `mkdir /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-tests-on-public-names`; from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`, `git worktree add ../card-tests-on-public-names/substrate -b card/tests-on-public-names modular-refactor` and `uv sync --extra dev` there; from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, `git worktree add ../card-tests-on-public-names/substrate-ui -b card/tests-on-public-names modular-refactor` and `ln -s /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/node_modules node_modules` there. Quote these paths: the folder name has a space. Push both branches. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/tests-on-public-names.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/tests-on-public-names/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. No test patches Runtime._resume_bootstrap: hold_resumed_run_start in substrate.agents.testing.runtime_faults holds a resumed run before it reads its record, and with the hold broken its own test and two here fail. The seam is beside cancel_on_creation, the registered home of runtime fault doubles, and not in substrate.testing as the card said. Findings of check_private_imports fell from 85 in 57 files to 73 in 48. inspect_record is tested on a record of forty events the test writes, and its two skips are assertions. Kept, each a private name of the module under test: _refuse_all_completed and _image_payloads of the session topology, _whole_characters, _decoded_hunks and _Glob of the daemon. Left: tests that reach private names of the command-line and Ollama responders, which the agent library would have to publish, and of daemon modules that later cards move. Rubber Duck Pass: in the record of an interrupt that arrives while the loop is busy, pairs and order hold; the pending interrupt and the hold leave no frame but a two-second gap, a vocabulary gap already recorded with sprint 211. Checks pass on the merged tree.
