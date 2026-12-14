---
id: 199
card: orchestration O-35
status: closed
pass_kind: functional
---

# Sprint 199 — the session package and its tests use only substrate's public names

## scope

Cards orchestration O-35 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

This is the first half of O-35, done inside substrate so that the second half is a plain move. Nothing changes place here and no behaviour changes.

First commit, the public names. These join `substrate.__all__`, with a `###` section each in `docs/api.md` in that file's manner (constants of one family may share a heading that names each): `BLOB_THRESHOLD_BYTES`, `BlobRef`, `BlobStore`, `Subscription`, `ViewName`, `Fragment`, `describe_error`, `append_at_rest`, `current_record_root`, `has_torn_tail`, `read_first_envelope`, `read_last_envelope`, `read_range`, `resolve_blob_payload`, the lifecycle structs `RunStarted`, `ProducerCompleted`, `ProducerFailed`, `ProducerCancelled`, and the kind constants `RUN_STARTED`, `PRODUCER_STARTED`, `PRODUCER_COMPLETED`, `PRODUCER_FAILED`, `PRODUCER_CANCELLED`, `TRIGGER_FIRED`, `TERMINATION_MATCHED`. Orchestration plan 5.1 item 3 calls for them.

Second commit, the session package. Every import in `src/substrate/session/` that reaches outside the package becomes an absolute import of a public name: kernel and record-view names from `substrate`; agent-library names from the `substrate.agents` module that owns them; measures from `substrate.language`; `substrate.home`, `substrate.views`, `substrate.termination` and `substrate.replay` names from `substrate` where it exports them, and otherwise as they are. `substrate.models` and `substrate.tools` imports stay, made absolute: A5 and A25 end them. Imports inside the package stay relative. An import placed inside a function to break a cycle stays there unless the cycle is gone; say which.

Third commit, the tests. The test files and support modules that import `substrate.session` take kernel and record-view names from `substrate` too. `substrate.kernel.log.framing` and `kernel.registration.Registration` do not become public: a test that uses them reaches the same check another way with every assertion kept, or is listed in the report with the line that needs it.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A description already there is left alone. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprints 197 and 198.

## context_files

- `sdd-kit-3/AGENTS.md`, `process/WORKING_AGREEMENT.md` (substrate)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (O-35, 5.1), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md` (B16, C8, C9)
- `src/substrate/__init__.py`, `docs/api.md`, `tests/test_public_api.py`, every file under `src/substrate/session/`

## signal contract

### Emits

None new. No record kind, payload or order changes.

### Consumes

The files under `context_files`.

### Invariants

- `process/signals/` is not modified.
- The committed session record replays to the same frames, and the five pinned frame files compare equal.

## artifact contract

### Files created

None.

### Files modified

- `src/substrate/__init__.py`, `docs/api.md`, files under `src/substrate/session/`, the test files and support modules that import `substrate.session`.

### Content assertions

- `git grep -nE '(substrate\.|from \.\.+)(kernel|record_views)' -- src/substrate/session` prints nothing.
- The same search over the test files that import `substrate.session` prints nothing, or only the lines the report lists.
- `git diff --stat` shows no file added, renamed or deleted.

### Command exit codes

- `uv run ruff check .`, `uv run ruff format --check .`, `uv run lint-imports`, `uv run mypy`, `uv run pytest tests/test_public_api.py`, and the changed test files with `-m "not realmodel"`: 0.

## observation contract

- `uv run python -c 'import substrate; print(sorted(substrate.__all__))'` lists the new names, and `import substrate` takes no longer than before, give or take its spread over ten runs; report both.
- One scripted session turn writes the same record before and after, but for ids and times: the pinned-frame tests show it.
- No screen changes, so there is no screenshot.

## done criteria

The session package and its tests use only substrate's public names, so moving them to substrate-ui changes addresses and nothing else.

## notes

The session package is 37 modules and its tests 126 files; the edits are to import lines. Work by script if that is quicker, then read the whole diff.

## self-review checklist

- [x] Scope names one concept.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command or a grep.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. One rule applied to every import line of one package; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`: `git worktree add ../card-session-public-names -b card/session-public-names modular-refactor`, then `uv sync --extra dev` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/session-public-names.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/session-public-names/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The test files this card writes, moves or splits, by path, before and after: the same test ids or a named map from old to new; `uv run ruff check .`, `uv run ruff format --check .`, `uv run lint-imports`; substrate-ui's `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. Merged `5e678270`, `88d5c0e1`, `c9fa36d7`: 25 names join the public API, and the session package and 81 of its test files take kernel and record names from `substrate`. A syntax-tree comparison of all 107 Python files shows no change outside import lines. Signal review: one turn of the committed session record reads in order, with every `ProducerStarted` paired; the five pinned-frame tests pass. Five test lines still use `kernel.registration.Registration` or `kernel.log.framing.frame`. The plan`s C8 command reads one name per heading and fails on the shared heading for the kind constants; `tests/test_public_api.py` is the check that holds. Checks pass on the merged tree.
