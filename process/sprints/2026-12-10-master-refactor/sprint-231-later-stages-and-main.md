---
id: 231
card: test harness 1 T27.5, its planning half
status: pending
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
