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
- A session whose record has a damaged byte near its end answers `POST .../end` with 200, `ended` and `seq` -1 (sprint 222, the same before and after). Read whether the person is told the record is damaged; if not, write the defect's card.
- `chat` with piped input that ends at once: sprint 198 could not confirm that it prints its reply. Confirm it or write the defect's card.

Then `python3 scripts/fold_entries.py`, the checks again with the same result, and `scripts/baselines/entries/` left empty.

A failure is fixed in the card that owns the code, as a commit of its own with its test, before this card closes.

Then the plan's stage 6 is read against the code. Rows that landed early are struck (DM9.1, DM9.2, DM9.3, DM9.6, DM9.7, DM12, the `score` half of B17, and what sprints 220 and 222 took of DM10, DM11 and DM17). DM21 comes before O-16, which needs it. O-16 becomes three cards: the tests by folder, the daemon and the scripts, the delete. Each open `?` of stage 6 is settled, and the breakdown is built again. A row is struck only when the code shows each field and function it names in its new home.

`load_daemon_config` (`daemon/sessions/lifecycle.py`) has a row in the daemon plan's mapping and no card: it gets one. Two things the plan's goal needs and no card holds are written as cards. One brings both branches to `main`: the order of the two merges, what an old state folder meets, and how to go back. The others make every name a full word, one card for each layer, orchestration first: `scripts/baselines/names.json` still allows 2,805.

`coverage/inventory.txt`, which the breakdown's builder checks paths against, dates from 2026-12-10: write it again from `git ls-files`, here and at the start of each later stage, and correct each card it then refuses. Three cards are known: hosts and workspace H-9 (`daemon/workspace/target.py`, `harness/daemon_fetch_parity.ts`), controller 15 (`harness/shakeout/stream_resume.ts`, now two files) and test harness 2b H2b-12 (`harness/shakeout/lib/client.ts`).

Two later stages are read too, where a review found their order or size wrong. Stage 7: the window host sends to the daemon what the service host refuses, and every `~` workspace (`electron/window_host/main.ts`), and daemon DM20 removes those routes before H-7, H-8 and H-14 end that use: DM20 comes to need all three, and the cards that run `file_service_parity.ts` after H-9 deletes it are put right. Stage 8: controller 18 and daemon DM26 fetch turns and the run graph so that two incremental Views can go, and ruling 12 keeps those Views: settle which is right, and cut the cards to what is left.

The card that renames orchestration's short names also takes the history out of its file headers (about twenty name a sprint or what came before it, against principle 7) and corrects `command_line/chat.py`, which tells a person that `/run` and `/list applications` are not shipped, though the daemon serves both.

Substrate tests 2-R2 is closed on evidence: on 2026-12-13 a search found no test in either repository that reads a record through `BUNDLED`, `bundled.record_path` or a private factory. In stage 10, test harness 1 T14, 2a T2A-4, 2c T2c.9 and 2d D7a each only run `check_names.py`, which the commit hook and GitHub run: they become one card.

## prerequisites

- Sprints 217 to 227 and 229, each closed with a green run on GitHub.

## context_files

- `sdd-kit-3/AGENTS.md`; `WORKING_AGREEMENT.md` (the rows of the modules named, and the sprint-card rules)
- `process/planning/2026-12-10-master-refactor/PLAN-2026-12-10-master-refactor.md` (7 to 10)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md` (T27), `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-daemon.md`
- `breakdown/GAPS-2026-12-10-master-refactor.md`, `breakdown/build_breakdown.py`
- the closes of sprints 197 to 227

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
- `breakdown/build_breakdown.py` exits 0 with stage 6 as the active stage.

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
