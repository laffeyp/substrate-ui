---
id: 231
card: test harness 1 T27.5, its planning half
status: closed
phase: 5
pass_kind: docs
---

# Sprint 231 — the later stages are put right, and the way to main is a card

## scope

Two things the plan's goal needs and no card holds are written as cards.

The first brings both branches to `main`. It names what must be true first and who checks it: a copy of a store the installed app wrote, opened and used by the packaged build of the branch and then opened again by the old app, records that hold two runs among it; one daemon to a store, since `server.py` deletes `daemon.sock` without asking whether a daemon answers and the boot scan marks another daemon's running sessions interrupted (`orchestration/registry/catalog.py`); a new version number, since both branches say 1.1.0 and substrate's changelog stops at 1.1.2 while it says 2.0.0; both merges together, substrate first, and both reverted together to go back; the 18 planning commits that only `main` has, which conflict in 18 files under `process/`; and the 90% coverage of changed lines that GitHub asks of a pull request and not of a push. When it runs is the owner's to say: the card says what each date costs.

The second set makes every name a full word, one card for each layer, orchestration first and product code before tests: `scripts/baselines/names.json` still allows 2,800, 1,235 of them in substrate-ui's tests. The card that renames orchestration's short names also takes the history out of its file headers (about twenty name a sprint or what came before it, against principle 7) and corrects `command_line/chat.py`, which tells a person that `/run` and `/list applications` are not shipped, though the daemon serves both.

Two later stages are read too, where a review found their order or size wrong. Stage 7: the window host sends to the daemon what the service host refuses, and every `~` workspace (`electron/window_host/main.ts`), and daemon DM20 removes those routes before H-7, H-8 and H-14 end that use: DM20 comes to need all three, and the cards that run `file_service_parity.ts` after H-9 deletes it are put right. Stage 8: controller 18 and daemon DM26 fetch turns and the run graph so that two incremental Views can go, and ruling 12 keeps those Views: settle which is right, and cut the cards to what is left.

Stage 9. Electron main M16 is void, since controller 22 passed in sprint 182. Window and editor D5 has no work of its own. D1 rests on a save the service host refuses now (`electron/service_host/write.ts`). `EditorArea.tsx`, `StudioPage.tsx` and `FileTree.tsx` are over 500 lines and no card splits them: one does. Each is checked in the code before it is struck, changed or written.

Stage 10. Four cards only run `check_names.py`: test harness 1 T14, 2a T2A-4, 2c T2c.9 and 2d D7a. They become one. The folder moves are weighed against the gate index, which already gives each gate its set: a move that changes a path and nothing else says what it buys or goes. The shared gate runner stays.

## prerequisites

- Sprint 230: both write the breakdown.

## context_files

- `sdd-kit-3/AGENTS.md`; `WORKING_AGREEMENT.md` ("Documents", "Working with the Architect", and the registry rows of the modules named)
- `process/planning/2026-12-10-master-refactor/PLAN-2026-12-10-master-refactor.md`, `BREAKDOWN-2026-12-10-master-refactor.md`, `breakdown/` (`build_breakdown.py`, the four card lists, their `CHANGES` files, `GAPS`)
- `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-hosts-workspace.md`, `-controller.md`, `-window-editor.md`, `-electron-main.md`, `-test-harness-part-1.md`, and parts 2a to 2f where a card named above stands
- `electron/window_host/main.ts`, `electron/service_host/`, `web/controller/`, `web/app/App.tsx`, `server.py`, `orchestration/registry/catalog.py`, `harness/gate_index.ts`, `.github/workflows/`

## signal contract

### Emits

None: no code changes.

### Consumes

The files under `context_files`.

### Invariants

- No product code, test or script changes but what rebuilds the breakdown.
- A row is struck only when the code shows each field and function it names in its new home; the evidence, a path or a commit, stands beside the strike.

## artifact contract

### Content assertions

- The builder runs, and no card needs one that comes after it.
- The card for `main` names, for each condition, the command or the look that proves it.
- Each claim above is confirmed with a path and line, or answered as wrong with its evidence.

### Command exit codes

- `python3 process/planning/2026-12-10-master-refactor/breakdown/build_breakdown.py` and `python3 process/planning/2026-12-10-master-refactor/coverage/check_coverage.py`: 0.

## observation contract

Not applicable: no behaviour changes.

## done criteria

The order of stages 7 to 10 runs without breaking the app between two cards, and the way to `main` can be followed by someone who did not write it.

## notes

The plan says what to build and in what order. It repeats no rule the working agreement states.

## self-review checklist

- [x] Scope names one concept.
- [x] `context_files` lists what must be read.
- [x] No new tag.
- [x] Every assertion is a command, a count or a comparison.
- [x] No observation contract: documents only.

## where to work

From `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`: `git worktree add ../card-later-stages-and-main -b card/later-stages-and-main modular-refactor`. Push the branch after each commit; merge nothing. A commit message says what changed and carries no attribution of any kind.

## close

Closed 2026-12-13. The later stages are read against the code and the way to `main` is a card. The breakdown is built again: 383 cards, 0 problems; stage 6 has 41, stages 7 to 10 have 28, 16, 24 and 15. `check_coverage.py`: unmapped 0, mapped more than once 0. No row of the plan waits on a sprint of stage 5. The supervisor read each commit in full and ran both scripts again.

| Claim of the card | Answer | Evidence |
|---|---|---|
| the window host sends the daemon what the service host refuses, and every `~` workspace | confirmed | `electron/window_host/main.ts:431, 494, 524, 602, 627` |
| DM20 removes those routes too early | confirmed | stage 7 now runs H-14, H-7 and H-8, then DM20, then H-9 |
| cards run `file_service_parity.ts` after it is deleted | changed | DM20 deletes it, not H-9; H-12, H-13 and O-18 run `save.spec.ts` |
| controller 18 and DM26 against ruling 12 | ruling 12 stands | both cards cut to the language view and the topology graph |
| M16 void; D5 without work of its own | confirmed | controller card 22 passed in sprint 182; D5 is part of W5 |
| D1 rests on a save the service host refuses | confirmed, its premise changed | `electron/service_host/write.ts:180`: refused with 409, not written in the wrong codec |
| three files over 500 lines have no card | five | W12 to W14 |
| four cards only run `check_names.py` | confirmed | one card, T14 |
| 2,800 names allowed, 1,235 in substrate-ui's tests | confirmed | one card for each layer |
| about twenty headers in orchestration hold history | wrong | nine, named in O-38 |
| `chat` says `/run` and `/list applications` are not shipped | confirmed | `command_line/chat.py:172-175, 190-192`; O-38 |
| 18 planning commits conflict in 18 files | changed | 18 commits, 24 conflicts, all under `process/planning/` |
| both branches say 1.1.0 | changed | substrate says 2.0.0 on both |
| a second daemon takes the first one's socket and marks its sessions interrupted | confirmed | `server.py:111-116`; DM30, and Electron main M18 for what the person reads |
| 90% coverage is asked of a pull request only | confirmed | `.github/workflows/ci.yml:109-112, 186-189` |

Section 11 of the master plan holds the way to `main`: six conditions, the command that proves each, and what each date costs. It names no date.

The first text of its first condition was wrong in a way that mattered: it took a turn on a copy of the store, and a manifest holds the full path of its record, so the turn would have written into the real one. The steps now rewrite every path first and compare the real store before and after.

**Rubber Duck Pass.** No signal is declared, so there is no trace to narrate. Observations: `/exit` reaches the model before the session ends (defect found in sprint 232; `resolved-here`, card O-40); a daemon that fails to start is shown to a person as a timeout (`resolved-here`, card M18); the current file list was ignored by git, so the breakdown's script ran only where someone had written it (`resolved-here`, in git since `8b90aa73`). Not checked: the 141 gate moves of stage 10 one by one, and the inside of the files W12 to W14 split. The checks passed on the merged tree here, and GitHub ran the whole Python suite on it (bbd8a3fa) and passed.
