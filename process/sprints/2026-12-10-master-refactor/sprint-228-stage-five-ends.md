---
id: 228
card: test harness 1 T27.5
status: pending
phase: 5
pass_kind: functional
---

# Sprint 228 — stage 5 ends

## scope

Cards test harness 1 T27.5 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md` (substrate-ui), in that order, one or more commits for each. Read each card's row there in full, the target table's rows for the files it names, and the checks it cites; the rows are the card. Line numbers in them are from 2026-12-10, before every TypeScript and Python file was reformatted: find the code by name. Where the code contradicts a row, stop that card, report it, and go on to the next one that does not depend on it.

The stage's last card. Everything put off to "the end of the stage" is listed here, and each is run or answered.

Run once, on one commit of each repository:
- The full tests of both repositories, and every check of the master plan's section 7.
- The Electron gate set, and the golden master.
- `npm run pack:dev`, then `packaged_app_smoke`. Then, in the packaged app with a temporary state folder, one session with a bundle, a role, a skill and a review run, a language view over the size that starts a child, and the trace sprint 200 owes.
- Owed with a real model: the tool tests of sprint 197, `handoff_live` (198), `tool_delegate_many` (214).
- The Rubber Duck Pass sprint 204 closed without: over the packaged session's trace, for the records list, a record's views, an attachment and the list of sessions by status. It goes in `sprint-204-CLOSEOUT-ADDENDUM.md`.
- Answered on 2026-12-13 and given their own sprints: `chat` loses its reply when piped input ends at once (232), and a damaged byte inside a record costs the lines after it, with nothing said (233).

Four things a review of 2026-12-13 found owing, each its own commit:
- The proof that behaviour did not change is kept in a scratch folder. One observation script goes into `harness/` with its scenes: a served daemon on a temporary state folder, stand-in drivers, and for each scene the answers, the trace's tags and the record's kinds, less ids and times, with a `--compare` of two checkouts. It is made from the scripts of sprints 222, 227 and 229, and proved by planting one difference. Stage 6 runs it before and after each card that touches a route. No recording goes into git.
- `KIT_DIARY.md` was last written on 2026-12-08. An entry for this refactor's stages 1 to 5 goes at its end, in the diary's own form. `BLACKBOARD.md` is not written.
- The log under hard rule 6 in `WORKING_AGREEMENT.md` has no entry after sprint 198, and later cards say "logged under hard rule 6". One entry covers sprints 199 to 233 and says what the unit of these cards is: one owner and its callers.
- `WORKING_AGREEMENT.md` and `README.md` are read against the code for statements that are no longer true, outside the registry: the section on the session vocabulary names `substrate.topologies.session.vocabulary`, and `README.md`'s row for `server.py` says it builds the session topology.

The full run also writes the two coverage files that GitHub reads on a pull request: run `diff-cover` once over each against `main` (the commands are in section 11 of the master plan, condition 6) and write both numbers in the close. They decide nothing here.

Then `python3 scripts/fold_entries.py`, the checks again with the same result, and `scripts/baselines/entries/` left empty.

A failure is fixed in the card that owns the code, as a commit of its own with its test, before this card closes.

`harness/run_gates.ts` stopped at the first gate that failed, so a run showed one fault at a time. It runs every gate since 2026-12-13 and lists every failure at the end, with the same exit code: proved with `SEARCH_STALL_PLANT=loop`, where `search_worker_stall` fails and `search_worker_pool` after it still runs. The gates were last run whole on 2026-12-12, before most of this stage, and GitHub runs none: faults in gates no sprint named are to be expected, and so are faults in the tests that need a real model.

## prerequisites

- Sprints 217 to 227 and 229 to 233, each closed with a green run on GitHub.

## context_files

- `sdd-kit-3/AGENTS.md`; `WORKING_AGREEMENT.md` (the rows of the modules named, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/PLAN-2026-12-10-master-refactor.md` (7 to 10)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md` (T27), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-daemon.md`
- the closes of sprints 197 to 233

## signal contract

### Emits

None new.

### Consumes

The files under `context_files`.

### Invariants

- The vocabulary is not modified.

## artifact contract

### Content assertions

- `ls scripts/baselines/entries | wc -l` prints 0.
- Each item above has its command, its exit code and its last line in the close, or the card that now owns it.

### Command exit codes

- Each command above: 0.

## observation contract

The packaged session above: its record kinds in order, its trace tags, and a screenshot of the window after the review run.

## done criteria

The program built from this commit starts, runs a session and stops, and nothing this stage put off is without an owner.

## notes

The only full run of the stage.

## self-review checklist

- [x] Scope names one concept, the end of the stage.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every assertion is a command or a count.
- [x] An observation contract is present.
- [x] No code of its own.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-stage-five-ends -b card/stage-five-ends modular-refactor`, then `ln -s ../substrate-ui/node_modules node_modules` there. Other builders are at work in their own worktrees; touch no file outside these cards. A baseline that must change goes in `substrate-ui/scripts/baselines/entries/stage-five-ends.json`, never in the shared files; a moved file takes its count with it and no total grows, except one or two import lines. Logs go in `/private/tmp/claude-501/s/562307510800/scratchpad/stage-five-ends/`. Push the branch after each card; merge nothing. Never `--no-verify`, never bare `git stash`. A commit message says what changed and carries no attribution of any kind. Leave no background job running; stop only processes this card started.

## the tests to run

All of them, once: the full tests of both repositories, the whole Electron gate set, the golden master and the packaged app. This is the one sprint of the stage that runs them. After a fix, the failing test and the tests of the changed code run again, not the whole.

## signal report

For each card: commit hashes, the files moved, each command's exit code and last line, the gates and test files run by name, and anything the row asks for that was not done.
