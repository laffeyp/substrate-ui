---
id: 210
card: building blocks E1, B18, B17 (`score`), substrate tests 1-M5
status: closed
pass_kind: functional
---

# Sprint 210 — the examples and the name registry leave the substrate package

## scope

Cards building blocks E1, B18, B17 (`score`), substrate tests 1-M5 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

Substrate's package holds building blocks and no example (master rulings 2 and 8). The examples become a folder beside the package, run by their module path, and the registry that ran them by name goes with the commands that used it. These cards cannot land one at a time: `cli/demo.py`, `cli/topology.py`, `cli/_common.py` and `cli/score.py` import what E1 moves, and the package may not import `examples/`.

Card E1, by its table rows. Everything left under `substrate/src/substrate/topologies/` moves to `substrate/examples/`: the conversation engine and its instruments, the four conversation examples, the five demonstrations, the spec references with `r1_ensemble` as `ensemble.py`, the README, and each committed record beside its example. `r1_ensemble_declared` is a second copy of `r1_ensemble`: delete it, and point its tests at the one that stays. `examples/ci_configurations.py` holds the zero-argument factories that make the committed records. `scripts/gen_topology_records.py`, `diff_regenerated_records.py` and `gen_walkthrough_records.py` read them there. The record of `code_review` stays with its pattern in `agents/patterns/`.

Card B18. Deleted: `register_topology`, `get_topology` and `_REGISTRY` in `kernel/registration.py`, `run --topology NAME`, `resume --topology NAME`, `cli/demo.py`, `cli/topology.py`, and the load in `cli/_common.py`. A topology is named by `--topology-module path.py:attribute`. Messages and docs that tell a reader to run `demo` name a command that works; run each one you write. If the public API or `docs/api.md` names the registry, both change together.

From card B17, only `score`: `cli/score.py` becomes `examples/conversation/score.py`, run as a module, with its test.

From substrate tests 1-M5: the tests that observe an example move to `substrate/examples/tests/`, and no test under `substrate/tests/` imports `examples` unless it tests the example through the command line.

In substrate-ui, three places read the registry's names. The program lists its own work only (ruling 2):
- `RecordCatalog` takes no demonstration names or paths; the two arguments go. `GET /api/records` lists the program's own records, with the `demo_*` fixtures it lists today.
- `list_topologies` lists the program's applications, from the catalog.
- The line `server.py` prints at start, and `command_line/chat.py`'s topology list, name the applications.
- A test that read the `code_review` record through the registry reads a record the tests own.

Report what a person can no longer see or run: the names that leave `GET /api/records`, the two verbs, the two options.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprint 206. Sprints 207, 208 and 209, being built, edit `orchestration/session/`, `orchestration/registry/` and `daemon/runs/records.py`.

## context_files

- `sdd-kit-3/AGENTS.md`, `WORKING_AGREEMENT.md` in both repositories (registry rows for the files below, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md` (1.4, the rows for `cli/`, `topologies/`, `scripts/` and the records, checks C1, C2, C10, C11, E1, B17, B18, section 6 item 1), master rulings 2 and 8
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (M5, R2, the rows of the examples' tests)
- every file under `../substrate/src/substrate/topologies/`, `../substrate/src/substrate/cli/`, `../substrate/src/substrate/kernel/registration.py`, the three generator scripts, `../substrate/pyproject.toml`
- `orchestration/records/catalog.py`, `daemon/app_state.py`, `daemon/sessions/build.py`, `command_line/chat.py`, `server.py`, `orchestration/tools/listings.py`

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified; `npm run signals` passes.
- Each example in its CI configuration writes the same record as the committed one, but for ids and times.
- Every verb that stays in `substrate` keeps its output and exit codes.

## artifact contract

### Files created

- `substrate/examples/` as the plan's rows give it, with `examples/ci_configurations.py` and `examples/tests/`.

### Files modified

- The command line, the three generators, `pyproject.toml` (the import contracts C1, C2 and C10 replace the old one; the wheel), docs, both registries, and the substrate-ui files named above. Deleted: `substrate/src/substrate/topologies/`, `cli/demo.py`, `cli/topology.py`, `cli/score.py`.

### Content assertions

- `git grep -nE 'substrate\.topologies|register_topology|get_topology|register_all' -- '*.py' '*.toml' '*.ini' '.importlinter'` prints nothing in either repository outside `_deprecated/` and `process/`.
- `git grep -nE '^(from|import) (examples|research)' -- src` prints nothing in substrate.
- The wheel (`uv build --wheel`) holds no example and no example record.
- `scripts/gen_topology_records.py` regenerates every committed example record, and `scripts/diff_regenerated_records.py` reports no divergence from the base commit.
- `substrate --help` lists `conformance`, `inspect`, `install`, `narrate`, `replay`, `resume`, `run`, `stats`, `tail`, `validate` and no other.
- A script compares every moved function with the old text by syntax tree. Report every difference.

### Command exit codes

- In substrate: `lint-imports`, ruff, mypy, `tests/test_public_api.py`, the moved tests and the changed tests with `-m "not realmodel"`: 0.
- In substrate-ui: `lint-imports`, mypy, `npm run typecheck`, `lint`, `signals`, the six checkers, and the tests `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.

## observation contract

- Run one example by its module path with `substrate run --topology-module`, then `replay`, `narrate` and `inspect` on its record. Paste the commands and the last line of each.
- Through a served daemon with a temporary state folder: `GET /api/records`, `GET /api/applications`, the `list_topologies` tool and the start line, before and after. Only the names this card takes out differ.
- No screen's code changes, so there is no screenshot.

## done criteria

Nothing in the substrate package is an example, nothing runs a topology by a registered name, and every example still runs and replays.

## notes

The largest risk is a test or a document that still needs the registry. Search for the names, not only for the imports.

## self-review checklist

- [x] Scope names one concept: examples are not part of the package.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command or a comparison.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. A folder leaves a package, with the commands that read it; logged under hard rule 6.

## where to work

Two worktrees side by side, so that `../substrate` resolves to the card's own copy: `mkdir /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-examples-leave`; from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`, `git worktree add ../card-examples-leave/substrate -b card/examples-leave modular-refactor` and `uv sync --extra dev` there; from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, `git worktree add ../card-examples-leave/substrate-ui -b card/examples-leave modular-refactor` and `ln -s /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/node_modules node_modules` there. Quote these paths: the folder name has a space. Push both branches. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/examples-leave.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/examples-leave/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within two hours and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. The substrate package holds no example. 44 Python files moved to substrate/examples/ or stayed with their pattern; a syntax-tree comparison found the examples, the conversation engine and its instruments unchanged. score runs as python -m examples.conversation.score. The name registry, the demo and topology verbs and the --topology option are gone; a topology is named by path.py:attribute. substrate --help lists the ten verbs of the plan. Test functions in substrate: 1,090 before, 1,091 after; the tests that covered only the deleted verbs went with them. The import contracts C1, C2 and C10 are the ones enforced now. In the program, the record list, list_topologies, the chat topology list and the start line name its own work only. Building blocks E3 is in this sprint: no test of the kernel or the library imports an example. Rubber Duck Pass: each example in its CI configuration writes the committed record again, with no divergence but ids and times; no pair missing, no order broken, no tag changed. Checks pass on the merged tree.

Correction, 2026-12-13. GitHub's runs of this sprint's merges failed in both repositories. Here the copied `code_review` record sat in a folder where a test expects two others; fixed by 50dea13d. In substrate a long error line was wrapped, and a coding gate could fail to kill a group already ended; fixed by 55dabb99. The close said the checks passed; it was written before that run ended.
