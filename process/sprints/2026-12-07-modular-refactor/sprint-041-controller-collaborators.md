---
id: 41
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 41 — the controller's nine collaborators

## scope

`web/vm/session_controller.ts` (1,409 lines) hands each of its remaining jobs to a collaborator in `web/vm/controller/`, one commit each. `SessionController` stays the one class the views hold, with the same public methods, and each method delegates. The controller keeps:
- the snapshot store: `snap`, `subscribe`, `onEvent`, `emit`, `patch`, `notifyListeners`;
- `handleEnvelope`;
- the wiring.

This is batch D4 of the breakdown (plan section 3.2); the plan sizes the controller at about 250 lines after it. Behaviour does not change.

## prerequisites

- 40

## context_files

- `../sdd-kit-3/AGENTS.md`, this card
- `web/vm/session_controller.ts` (all of it), `web/vm/controller/host.ts`, `stream_fold.ts`
- the files that import a moved name: `web/app/editor/Centre.tsx`, `web/reveal/__tests__/before_turn.spec.ts` (`setBeforeTurn`, `BeforeTurnResult`); `web/app/derive/slash.ts`, `web/app/state/input_bar.ts`, `web/app/__tests__/slash.spec.ts` (`SlashCatalogEntry`)

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. Run every command in the foreground.

## the shape of a collaborator

- **A class that owns its state.** Each collaborator is a class owning the fields that only it uses, made once by the controller's constructor and handed a host, as `StreamFold` is.
- **The host.** It is an object of arrow functions over the controller's members: what the collaborator may do to the controller. `host.ts` declares a shared `SnapshotHost`, with `snapshot`, `patch`, `emit`, `client` and `paneId`. Each collaborator's host extends it with only what that collaborator calls.
- **Calls between collaborators go through the host.** A collaborator that calls another, as `sendTurn` calls `openSession`, does so through a host member the controller wires to the other collaborator. No collaborator imports another collaborator, or the controller. `npm run cycles` checks the second.
- **The public method stays.** Each public method of `SessionController` stays, as a one-line delegation. Specs and views call the same names.
- **Moves are unchanged.** Each method moves with its body and comments, with `this.x` read as `this.host.x` or as the class's own field.

## the commits, in this order

1. **`catalog_reads.ts`:** `loadDriverRoster`, `loadLiveSessions`, `loadTopologyGraph`, `loadAssays`, `loadAssayReport`, `loadRecentWorkspaces`, `addWorkspace`, `loadSessionsByWorkspace`, `fetchPaged`, `loadBundleRoster`, and the field `cliLoginSupported`, which `picks` reads through its host.
2. **`session_work.ts`:** `refreshTasks`, `refreshRuns`, `refreshChildren`, `stopRun`, `stopTask`, and their timers and `childrenSeen`.
3. **`language.ts`:** `refreshLanguage`, `loadLanguage`, `setLanguage`, and `languageTimer` and `languageRequest`.
4. **`turns.ts`:** `sendTurn`, `interruptTurn`, `waitingEchoes`, `saveWarnings`, `ackPending`, `setBeforeTurn`, `beforeTurn`, `NOTHING_SAVED`, `BeforeTurnResult`. `Centre.tsx` and `before_turn.spec.ts` import `setBeforeTurn` and `BeforeTurnResult` from here. `RowHost`'s echo collections and `FoldHost`'s ack come from the turns object.
5. **`attach.ts`:** `openSession`, `attachRun`, `attachRecordRoot`, `openRecord`, `attachExisting`, `endSession`, `closeStreamOnEnd`, `forceClose`, and `endedEmittedFor`. The three per-record resets become one `resetRecord()`; each caller keeps the fields that only it clears. The attach reset leaves `backgroundTasks` from the pane's previous session; that defect is carried unchanged, and its fix is a card of its own.
6. **`picks.ts`:** `pickDriver`, `pickDriverVersion`, `maybeOpenAuthPrompt`, `openAuthPrompt`, `pickControls`, `pickBundle`, `pickWorkspace`.
7. **`settings.ts`:** `nameSession`, `setControl`, `setThink`, `setReasoningEffort`, `renameSession`, `controlRow`, `guidanceLevel`, `noteLine`.
8. **`slash.ts`:** `SlashCommand`, `SlashCatalogEntry`, `slashCommands`, `slashCatalog`, `submitLine`. The three importers of `SlashCatalogEntry` import it from here. The `/think` entry keeps reading the levels from the snapshot.
9. **`studio.ts`:** `validateSpec`, `buildSpec`. They post to `/api/validate` and `/api/build`, which no daemon route serves; that defect is carried unchanged, and its fix is a card of its own.

Each commit is named `web/vm/controller/<module>.ts: <its job>, from the controller`.

## the rules

- Each new file is under 500 lines. If one would pass it, split it by job and say so.
- Write no comments of your own beyond a one-line header for each module and one line on each host member.
- Suppressions in `eslint-suppressions.json` follow their functions, and no total rises.
- If a check refuses a commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none new; every tag the moved methods emit, unchanged.

### Consumes

- none.

### Invariants

- The vocabulary is not modified.

## artifact contract

### Files created

- the nine modules in `web/vm/controller/`

### Files modified

- `web/vm/session_controller.ts`, `web/vm/controller/host.ts`, the five importers above, `eslint-suppressions.json`

### Content assertions

- `wc -l web/vm/session_controller.ts` under 400 after commit 9.
- `grep -l "from \"./\(catalog_reads\|session_work\|language\|turns\|attach\|picks\|settings\|slash\|studio\)\"" web/vm/controller/*.ts` prints nothing: no collaborator imports another.

### Command exit codes

Before each commit, report each exit code: `npm run build`, `npm run cycles`, `npm run dup`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py`, `npm run test:unit`, `npx tsx harness/vm_smoke.ts`; all 0.

## observation contract

The Supervisor runs the gates that drive the collaborators, each alone, after the sprint:
- catalog reads: `no_default_model`, `records_workspace_box`, `assay_page`, `structure_lists_producers`;
- session work: `tasks_gate`, `run_panes`, `delegate_pane`;
- language: `language_lens_views`, `language_bar_line`;
- turns: `input_bar`, `turn_ack_after_attach`, `escape_interrupts_queued`, `editor_save_on_send`;
- attach: `resume_ended_session`, `record_open_signals`, `stream_resume`;
- picks: `cli_login_signals`, `model_half_starts_session`, `choose_folder_starts_session`;
- settings: `naming_sessions`, `controls_mid_session`, `think_level`;
- slash: `slash_menu`, `slash_tab_complete`, `slash_choice_keys`;
- studio: `studio_page`.

### UI driving steps

- each gate's own.

### Expected log substrings

- each gate's pass line.

### Expected runtime signals

- each gate's.

### Expected screenshot / visual state

- none beyond the gates.

## done criteria

The nine commits are pushed, the checks above return 0, and no background process is left running.

## notes

- You are the builder. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`. Write no attribution line. Do not run the gates: the Supervisor does.
- Your final message gives:
  - each commit's hash;
  - each command's exit code;
  - each file's line count;
  - each host's members;
  - anything in this card you found wrong.

## self-review checklist

- [x] Scope: nine collaborators, one commit each, the public API unchanged.
- [x] Targeted gates per collaborator, run by the Supervisor.
- [ ] Sprint sweet spot: about fifteen files. Logged when the sprint closes.
