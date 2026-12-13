---
id: 234
card: master plan section 8, the order of stage 6
status: closed
phase: 6
pass_kind: docs
---

# Sprint 234 — stage 6 is made ready to start

## scope

A review of 2026-12-13 took the first ten cards of stage 6 against the code and found the list not ready. Each point below is checked in the code, then applied to the plan or answered as wrong with its evidence. The cards are then read once more by the question a builder asks: does the code it names exist, can one person read its diff, and can its gate fail if the work is wrong.

- **The path check.** `known()` in `breakdown/build_breakdown.py` accepts a path that only a plan names, so window and editor D6 passed with `web/window/dialogs.ts`, a file that is not there (`dialog_state.ts` is). A path a card writes is in `coverage/inventory-current.txt`, or the card marks it new. Every card of stage 6 and later that fails is corrected.
- **Code with no caller.** Orchestration O-31 writes five modules in the first wave whose first callers come in the seventh, and its gate runs specs against the routes that still hold the old code. Its parts go into the cards that use them: the turn builder into DM13, the field table into DM14, the opening into DM15, the served root into DM18. DM16 repeats a defect DM14 owns: struck. O-34 and DM27 make a route that no page reads: each stands beside the card that makes the page read it, or is struck.
- **A save keeps the file's permissions.** `electron/service_host/write.ts:273` makes the temporary file with mode 0600 and renames it over the target, so a script saved in the editor no longer runs (`WORKING_AGREEMENT.md:664` says so since 2026-12-05). It becomes a defect card in the first wave, its failing test first, and H-3 then records the right answer. The daemon's second copy of the save is deleted in stage 7 and is not repaired.
- **Defects whose needs are met come first.** DM30, the second daemon on one store, with M18; hosts and workspace H-17 and controller 16, which leave the editor showing an old file after a command-line driver has changed it; window and editor D3, if the focused pane can be passed without the window store. Each goes to the first wave it can run in, whatever its layer.
- **A store that two versions share.** Before any other card: the program of `main` and the program of the branch, on one made-up store. `main`'s daemon makes sessions with the deterministic driver; the branch opens the store, takes a turn in an ended session, starts a run and a child; `main` opens it again, lists every session and reads the record with two runs to its end. It is a card of its own on sprint 228's observation script, run again after daemon DM25. It takes nothing from the owner's store; condition 1 of section 11 stays for that.
- **The name cards.** Every name is a full word: that rule stands. `check_names.py` does not see the names of a loop, a comprehension, a `with`, an `except`, or a TypeScript parameter, so it cannot prove the rule: a card teaches it first, and the baseline then holds what is there. Each layer is renamed when its last moving card has landed, so that no name is corrected in a file a later card deletes. `harness/` and `scripts/` get the card they lack.
- **O-40 ends the class.** A message that ends the session reaches the model by `/exit`, by `/exit` after a changed setting, and by the turn cap. One predicate says that a message ends the session, and every Trigger that starts the model reads it.
- **One job, one card.** T2A-3, T2A-10, H2b-8 and F9 change 21 import lines in six files: one card.
- **Stages 7 to 9.** `web/controller/stream_fold.ts` and `attach.ts` are in no card though the target has neither: a card before controller 15 moves their functions to the owners card 4 gave their fields. Nine test and harness files over 500 lines have no card: one is written, or the plan says why not. The rows are read against the code as sprint 230 read stage 6.
- **Counts in a card.** A number that moves with the tree gives way to the command that prints it.

## prerequisites

- Sprints 230 and 231, closed. It runs beside sprint 228 and lands after it.

## context_files

- `sdd-kit-3/AGENTS.md`; `WORKING_AGREEMENT.md` ("Documents", and the registry rows of the modules named)
- `PLAN-2026-12-10-master-refactor.md`, `BREAKDOWN-2026-12-10-master-refactor.md`, `breakdown/` whole, and in `layers/` the orchestration, daemon, hosts-workspace, controller, window-editor and test harness plans
- the code each corrected card names; `scripts/check_names.py`; `tests/test_build_breakdown.py`, `tests/test_plan_waves.py`

## signal contract

### Emits

None: no product code changes.

### Consumes

The files under `context_files`.

### Invariants

- No product code changes. `build_breakdown.py` and its test are the only code.
- Every ruling of the master plan's section 6 stands.

## artifact contract

### Content assertions

- `build_breakdown.py` fails on a card that writes a path which is neither in the tree nor marked new; its test plants one.
- No card of stage 6 creates a module whose first caller is in a later card, unless the card says which hook or test keeps it alive and why.
- A table in the close answers each point above: applied, changed or wrong, with path and line.

### Command exit codes

- `build_breakdown.py`, `check_coverage.py`, and the tests of the two breakdown scripts: 0.

## observation contract

Not applicable: no behaviour changes.

## done criteria

A builder can take the first ten cards of stage 6 in order, find the code each describes, and see its gate fail before the work is done.

## notes

A point that fixes a defect for a person comes before one that tidies. The order orchestration, daemon, hosts, controller, window stands for everything else.

## self-review checklist

- [x] Scope names one concept, the readiness of the next stage.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every content assertion is a command, a test or a table.
- [x] No observation contract: documents only.
- [x] One script and the plan.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-stage-six-made-ready -b card/stage-six-made-ready modular-refactor`. Push the branch after each commit; merge nothing. A commit message says what changed and carries no attribution of any kind.

## close

Closed 2026-12-13. Stage 6 can start. The breakdown holds 386 cards, 0 problems; stage 6 has 39, stages 7 to 10 have 31, 18, 23 and 16. `check_coverage.py`: unmapped 0, mapped more than once 0. The supervisor read each commit in full and ran both scripts again.

| Point | Answer | Where |
|---|---|---|
| a card may write a path that only a plan names | confirmed, ended: from stage 6 on a path is in the tree or marked `(new)`, with four tests | `breakdown/build_breakdown.py`; the list of files is rebuilt from git with its configuration files and fixtures |
| window and editor D6 names a file that is not there | confirmed; `dialog_state.ts`. Eight bare spec names and two more paths corrected | window and editor plan; the card lists |
| O-31 writes code nothing calls | confirmed, struck; its parts are written by DM13, DM14, DM15, DM18 and DM26, each with its caller | orchestration and daemon plans |
| DM16 repeats DM14 | confirmed, merged | daemon plan |
| O-34 and DM27 make a route no page reads | confirmed; in stage 8, where `RunListing` reads it and two routes go | daemon and controller plans |
| a save strips the file's permissions | confirmed; H-18, first wave. A new file gets the mode the umask gives; a private file's temporary copy is never open to others | `electron/service_host/write.ts:273` |
| DM30, H-17, controller 16 and the first half of D3 wait without need | confirmed; all in stage 6, DM30 and H-17 in the first wave | `server.py:110-124`; `web/controller/stream_fold.ts:197`; `web/app/App.tsx:527` |
| no one has tried a store that two versions share | confirmed; `master store-1`, the first card | master plan, section 11 |
| the name check does not see every name | confirmed; F18 teaches it, and each name card follows the last move of its layer; `harness/` and `scripts/` get F19 | `scripts/check_names.py:52-69` |
| `/exit` is one of three ways | confirmed; O-40 reads one predicate in five Triggers | `orchestration/session/triggers.py` |
| four cards change 21 import lines | confirmed; one card, T2A-3 | test harness plan 2a |
| `stream_fold.ts` and `attach.ts` are in no card | confirmed; controller 4a, before 15 | controller plan |
| nine files over 500 lines have no card | confirmed; F17 and M19 | `scripts/baselines/file_size.json` |
| stages 7 to 9 read row by row | changed: the first card of each stage reads its rows against the code as it then stands, since the stage before it moves that code | master plan, section 8 |

**Rubber Duck Pass.** No signal is declared. Observations: two new cards first took ids that other cards held, and the count of stage 2, one short, showed it (`resolved-here`); a card moved forward on 2026-12-13 had passed the old check with a path that does not exist (`resolved-here`, the check); the second and third path of O-40 and the fix of H-18 are read from the code and not tried (`recorded`; each card's failing test comes first). The checks passed on the merged tree here, and GitHub ran the whole Python suite on it (87d18ed7) and passed.
