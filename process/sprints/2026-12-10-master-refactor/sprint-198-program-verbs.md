---
id: 198
card: building-blocks B19
status: closed
pass_kind: functional
---

# Sprint 198 — the program's seven command-line verbs leave substrate for command_line/

## scope

Cards building-blocks B19 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

Both repositories change. Read the daemon plan's table "The program's command line" too: it names each module of `command_line/` and its source. `builder`, `bundle`, `chat` (as `chat_stream.py` and `chat.py`), `daemon`, `handoff`, `language`, `session`, `_daemon.py` (as `daemon_client.py`) and the config loader and `_defaults` of `_common.py` (as `configuration.py`) move. The program runs as `python -m command_line <verb>` from substrate-ui. `interpreter.py`, `score.py` and the name `_common.py` stay in substrate until B17.

Exit codes, the stderr console and what else the verbs take from `substrate/cli/_common.py` are private to substrate's CLI. The verbs get their own in `command_line/`; do not import a private substrate name and do not copy the event-line or topology-loading code they do not use. `substrate` with no verb starts `chat` today; it prints its help after this card. The verbs still import `substrate.session` (bundle templates, handoff, language lines, `MODEL_REPLY`, `SessionStatus`): write those imports as they are, and orchestration O-35 repoints them. Text a verb prints that names `substrate chat`, `substrate daemon` and so on names the new command.

`server.py` and `substrate_boundary.py` take the daemon client from `substrate.cli._daemon` today (`tcp_host_port`, and the client `daemon/sessions/build.py` hands the `run_topology` tool). `substrate_boundary.py` takes it from `command_line.daemon_client` until O-11 and DM21 end those two uses. Add an import-linter contract: nothing but `substrate_boundary.py` (which is outside the graph) and tests imports `command_line`, and `command_line` is a root package. Add the folder to the lists sprint 195 added `orchestration/` to: the packaged app's files, mypy, the hooks, the complexity and dead-code checks, jscpd, mutmut, `smallest_test_set.ts`, the vocabulary parity scan. Empty substrate's `check_package_names.py` baseline of the six imports these files held. Update substrate's `RUNBOOK-2026-11-20-substrate-r4.md` rows for `language` and `handoff`, and the gate `harness/shakeout/handoff_live.ts` if it runs the verb.

Tests move from `substrate/tests/cli/` to `tests/orchestration/command_line/` and `tests/orchestration/bundles/` by the rows of substrate tests part 1, without sprint numbers; `test_score_command.py` stays. They drive substrate-ui's own daemon in its own repository now, so `tests/support/_ui_daemon.py` and its skip go; use `tests/_serving.py`. No test may touch the real `~/.substrate`.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprint 195 (`orchestration/` and its import contracts).

## context_files

- `sdd-kit-3/AGENTS.md`, `WORKING_AGREEMENT.md` (its registry and sprint-card rules)
- `web/vocabulary/signals/versions/current.json`
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-building-blocks.md` (B17, B19, the `cli/` rows), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-daemon.md` (section 1, "The program's command line"), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md` (the `tests/cli/` rows, P2)
- every file under `substrate/src/substrate/cli/` that moves, `server.py`, `substrate_boundary.py`, `.importlinter`, `tests/_serving.py`

## signal contract

### Emits

No new tag. A verb that opens a session or sends a turn makes the daemon fire `SESSION_CREATED` and `TURN_ACCEPTED`, as it does today.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary file is not modified; `npm run signals` passes.
- Each verb sends the same requests to the daemon.

## artifact contract

### Files created

- `command_line/` with the modules of the daemon plan's table, `console.py` and `__init__.py`; the moved tests under `tests/orchestration/command_line/` and `tests/orchestration/bundles/`.

### Files modified

- `substrate_boundary.py`, `.importlinter`, the tool lists, `harness/shakeout/handoff_live.ts`, `WORKING_AGREEMENT.md`; in substrate, `cli/__init__.py`, `cli/_common.py`, `scripts/check_package_names.py`, the runbook.

### Content assertions

- `substrate --help` lists none of the seven verbs; `python -m command_line --help` lists all seven.
- `.importlinter`'s `public-names-only` contract has `command_line` as a source, with no ignore row.
- `git grep -nE 'substrate\.(kernel|record_views)' -- command_line` prints nothing.

### Command exit codes

- `lint-imports` and `mypy` in both repositories, the moved tests, the checkers: 0.

## observation contract

- Against a daemon served on a free port with a temporary state folder, `chat` opens a session, sends a turn and prints the reply; `session`, `bundle`, `handoff` and `language` print what they print today. The moved tests drive each.
- Each verb's `--help` is the old text but for the program's name.
- `handoff_live` needs a live model and is run at the stage's end.
- No screen changes, so there is no screenshot.

## done criteria

The seven verbs run from substrate-ui with the same behaviour, and substrate's command lists none of them.

## notes

This card was sent out without these sections, which were added on 2026-12-12 after it was first built and before it was merged.

## self-review checklist

- [x] Scope names one concept.
- [x] `context_files` lists what must be read.
- [x] Emits names only tags in `web/vocabulary/signals/versions/current.json`.
- [x] Every content assertion is a command or a grep.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. A whole-module move cannot be split without a broken commit; logged in `WORKING_AGREEMENT.md` under hard rule 6.

## where to work

Two worktrees side by side, so that `../substrate` resolves to the card's own copy: `mkdir /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-program-verbs`; from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate`, `git worktree add ../card-program-verbs/substrate -b card/program-verbs modular-refactor` and `uv sync --extra dev` there; from `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, `git worktree add ../card-program-verbs/substrate-ui -b card/program-verbs modular-refactor` and `ln -s /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui/node_modules node_modules` there. Quote these paths: the folder name has a space. Push both branches. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/program-verbs.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/program-verbs/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, `npm run test:unit:coverage` (the specs and the coverage floor GitHub enforces; add specs if it falls under, never lower it); `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. In substrate: `uv run ruff check .`, `uv run ruff format --check .`, `uv run lint-imports`, `uv run mypy` as its CI runs it, and the test files that import a changed module. In substrate-ui: `uv run --project ../substrate lint-imports`, `mypy server.py daemon orchestration`, the moved tests and the tests that import a changed module. Moved tests: the same test ids, or a named map from old to new. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-12. Merged substrate `f58f63b4`, `a96e2876` and substrate-ui `8e118c92`, `1a0aa197`, `a15ce839`, `3e87564f`. The seven verbs run as `python -m command_line <verb>`; `substrate` alone prints its help. `RUN_FINALISED` is public. Signal review: a served daemon wrote `SESSION_CREATED` then `TURN_ACCEPTED` for one `chat` turn, each with its declared fields; no missing pair or wrong order. Recorded: the daemon fires no tag when a session is ended by request, and `chat` prints no reply when piped input ends at once (the code moved unchanged; the old command was not run to confirm). `handoff_live` was not run; it needs a live model. Checks pass on the merged tree.
