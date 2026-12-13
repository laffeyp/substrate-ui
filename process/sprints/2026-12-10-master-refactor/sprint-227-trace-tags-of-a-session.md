---
id: 227
card: the recorded vocabulary gaps
status: closed
phase: 5
pass_kind: functional
---

# Sprint 227 — the trace says when a session and a run end

## scope

Cards the recorded vocabulary gaps of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-orchestration.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

The closes of this stage record these things, which happen and which no signal says. The kit resolves an observation that comes back in three sprints.

- A session ended by request (198, 201, 205).
- A one-shot run started and finished (197, 206).
- A failed model probe (203).
- The two sessions a pair opens, with no `SESSION_CREATED` (209).
- An attachment sent by reference: `TURN_ACCEPTED` counts them and does not say which or why (218).
- A session deleted, its settings changed by `PATCH`, a turn interrupted, and a save through `POST .../file/written`: none leaves a tag in the server's trace (217). `FILE_WRITTEN` fires from the `PUT /file` route alone.
- A Trigger the kernel quarantined (225): the record holds `PredicateQuarantined`, the server's trace and the page say nothing, and the session stays alive and does nothing.
- On the record, not the trace: the `tool` Producer writes `ToolProgress` and declares `ToolResult` alone, and `SESSION_KINDS` holds neither `ToolProgress` nor `ModelReplyFragment` (219). Say whether a kind a Producer writes and does not declare is a fault of the declaration or of the check that let it pass, and correct the one at fault.
- A fault inside `orchestration/` (daemon DM8, brought forward): `fault_where` in `daemon/trace.py` counts frames of `daemon/` and `server.py` alone, so a fault in code this stage moved out of the daemon is recorded under the route's name, or as `unknown`. It reads `orchestration/` frames too. Its failing test is committed first, in `tests/test_server_faults.py`, then the fix. The fix changes what a field says, so its notes change in this sprint's version bump: `RUN_FAULTED.where` and `SERVER_UNCAUGHT.where` read "the deepest function in server.py or under daemon/", `SERVER_FAULTED.where` reads "handler function name", and `RUN_FAULTED`'s emit site still names `daemon/runs/routes_topology.py`. `test_create_turn_refusal_and_fault` and every other test that reads `where` is read before the change: each names the function it expects now, and why.
- `FILE_WRITTEN`'s note names `SessionRegistry.append_event`, a class that is gone: the note is corrected in the same version.

For each, read what the trace shows today and who would read more. Write a typed proposal (`sdd-kit-3/grammar/PRINCIPLES.md`), ratify or refuse it on the three grounds, and say why. A tag that nothing would read is refused. Ratified ones go in one version bump, with their emit calls and tests. `orchestration/` emits no trace tag and imports no `daemon` module: the owner hands the fact to the caller that emits, as sprint 220 does for `RUN_FAULTED`.

A move changes no behaviour: the code goes whole, its importers follow in the same commit, and no re-export or shim stays behind. Nothing exists twice. Full-word names; a name another module imports has no leading underscore. Every new file is under 500 lines. The canonical home registry (`WORKING_AGREEMENT.md`, or `process/WORKING_AGREEMENT.md` in substrate) carries every module created or moved, with its noun, decision and owned state, in the same commit, and names no path that is gone. A card that touches `web/` also leaves `npx tsx harness/golden_master.ts --compare` identical. No comment anywhere but one short description at the top of a file where it needs one. A defect's failing test is committed before its fix. The commit hook formats the staged files; never wrap a line by hand.

## prerequisites

- Sprint 222, which gives ending and stopping their owners. They are committed on `card/background-work-and-stopping` at `40aa5d2e`: this card branches from there, merges `modular-refactor` when 222 lands, and lands after it.

## context_files

- `sdd-kit-3/AGENTS.md`; `WORKING_AGREEMENT.md` (the rows of the modules named, and the sprint-card rules)
- `sdd-kit-3/grammar/PRINCIPLES.md`
- `web/vocabulary/signals/proposals.json`, `versions/current.json` and the newest version, its rationale, `scripts/gen_signals.py`, `scripts/read_trace.py`, `daemon/trace.py`
- `orchestration/session_ending.py`, `orchestration/applications/one_shot_runs.py`, `orchestration/drivers/ollama_probe.py`, `orchestration/inputs/attachments.py` and their callers in `daemon/`
- the closes of sprints 197, 198, 201, 203, 205, 206, 209, 217 and 218

## signal contract

### Emits

The tags ratified in this card, named in its report.

### Consumes

The files under `context_files`.

### Invariants

- One version bump. Old captures still parse.
- Every new tag has a pair or a reason it has none.

## artifact contract

### Files modified

- The vocabulary, its generated files and rationale, the emit calls, their tests.

### Content assertions

- `npm run signals` passes at the new version.
- `proposals.json` holds an answer for each, with its grounds.

### Command exit codes

- `lint-imports`, ruff, mypy, `npm run signals`, the six checkers; the changed tests and those `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists, with `-m "not realmodel"`: 0.

## observation contract

Through a served daemon with a temporary state folder: each event once, and the trace read back with `scripts/read_trace.py`. Then the same in the app built by `npm run pack:dev`, with a temporary state folder: by the working agreement's trace rule, no sprint that adds a tag closes until the tag has fired in the packaged app's trace.

## done criteria

The trace of a session shows how it ended, and each gap has an answer.

## notes

No text a person or a model reads changes.

## self-review checklist

- [x] Scope names one concept, what the trace leaves out.
- [x] `context_files` lists what must be read.
- [x] Every content assertion is a command, a comparison or a count.
- [x] An observation contract is present.
- [ ] Two files or fewer: no. One vocabulary change and its emit calls; logged under hard rule 6.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-trace-tags-of-a-session -b card/trace-tags-of-a-session 40aa5d2e`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/trace-tags-of-a-session.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/trace-tags-of-a-session/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Stop within ninety minutes and report what is left. Leave no background job running; stop only processes this card started.

## the tests to run

The gates each row names that can run without the whole suite; the specs and tests that import a changed module; `npm run typecheck`, `npm run lint`, `npm run cycles`, the specs this card changes, by path; `scripts/check_file_size.py`, `check_names.py`, `check_private_imports.py`, `check_gate_index.py`. For a gate that drives the app, `npm run build` first. `npx tsx scripts/smallest_test_set.ts --base modular-refactor` lists what the change touches. Never the full suite or a whole gate set.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.

## close

Closed 2026-12-13. The server's trace says what it left out. Vocabulary 0.87, 182 tags, seven of them new: `SESSION_ENDED`, `SESSION_DELETED`, `SESSION_EDITED`, `INTERRUPT_ANSWERED`, `APPLICATION_RUN_STARTED`, `APPLICATION_RUN_FINISHED`, `MODEL_PROBE_FAILED`. `SESSION_CREATED` is written from one callback of `SessionCatalog.create`, so the two sessions of a pair and a delegate's child, which no trace named, appear. Each application run that starts closes with one tag, whichever way it ends, a run the quit stops among them. `SESSION_EDITED` names the fields whose value changed, also when the same request is then refused. `fault_where` reads frames under `orchestration/` (daemon DM8, done here), so a fault there is named by its own function. `SESSION_KINDS` gains `ModelReplyFragment`, `SESSION_EXTERNAL` gains `ToolProgress`, and a test compares the set with what `session_topology` registers; it was compared with a copy of itself.

Refused, with the grounds in `proposals.json`: a tag for a quarantined Trigger and the references of a `TURN_ACCEPTED`, since the record holds both and the page shows the first; a server tag for a save through `POST .../file/written`, which would count one save twice.

Observed in a served daemon and in the packaged app built from `13901226`, each with a temporary state folder: every new tag fired, read back with `scripts/read_trace.py`, no rule broken and the launch closed. The last commit, a `PATCH` refused after it changed a field, came after that package and is shown by two tests through a served daemon. Shown by tests alone, under planted faults or fixtures, as the trace rule allows for failure rows: `RUN_FAULTED`; `APPLICATION_RUN_FINISHED` with `failed` and `incomplete`; `SESSION_ENDED` with `ended_mid_turn` and `torn`; `INTERRUPT_ANSWERED` for a turn that was running; `SESSION_DELETED` for a descendant; a second `MODEL_PROBE_FAILED` after a recovery.

**Rubber Duck Pass**, over the packaged trace. `SESSION_CREATED`, `TURN_ACCEPTED` with one attachment, by reference; `SESSION_EDITED` names `per_turn`; `INTERRUPT_ANSWERED` says nothing was running; `SESSION_ENDED` `ended` at seq 40. A second session is ended `fresh` at seq -1; a third is deleted. `MODEL_PROBE_FAILED` names the model and `URLError`. Two `APPLICATION_RUN_STARTED`, one awaited and one not, are each followed by `APPLICATION_RUN_FINISHED` with the same run id. Two `SESSION_CREATED` for the pair. `SERVER_STOPPED`, `SERVER_EXITED` with code 0, `APP_QUIT_COMPLETED`. Missing pair: none. Order: `MODEL_PROBE_FAILED` stands before the `SESSION_CREATED` whose model it asked about, as the probe runs first (expected). Payload anomaly: the agent route's `TURN_ACCEPTED` leaves out `by_reference`, a required field (`deferred` to daemon DM13, stage 6, which gives both routes one turn builder). Vocabulary gap: none left of the list. Timing and tone: none. The golden master passes with its records unchanged.

GitHub's first run on the merge (`daf7a785`) failed one test of 2,010: `test_session_patch_fields_parity_162.py` reads the text of `routes_edit.py`, and the last fix had moved that text into `_apply_patch`. The test imports nothing from the file, so `scripts/smallest_test_set.ts` did not pick it. The test is corrected, and the script now picks a test that names a changed file in quotes. The next run passed every test and failed its coverage step: this sprint's fault-location tests compiled probes under the names of files in `daemon/` and `orchestration/` that do not exist. The probes stand in a temporary folder now. The checks passed on the merged tree here, and GitHub ran the whole Python suite on it (bbd8a3fa) and passed.
