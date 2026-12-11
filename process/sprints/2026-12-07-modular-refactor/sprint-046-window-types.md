---
id: 46
status: withdrawn
phase: 1
pass_kind: architecture
---

# Sprint 46 — the window's comments, its types, the picker's options and the pane labels (withdrawn, never run: written under round 4's method, which plan round 5 withdraws; its `AppHost` is withdrawn by round 5 section 4.1)

## scope

`web/app/App.tsx` (1,383 lines) gets its comments rewritten. Then three modules move out to a new folder, `web/app/window/`:
- `types.ts`, holding the window's state types and the `AppHost` interface;
- `picker_options.ts`, holding the guidance, length and tone lists;
- `pane_labels.ts`, holding the three label methods as functions over the host.

These are batches E0 and E1 of the breakdown (plan section 3.4). Behaviour does not change.

## prerequisites

- chain F closed

## context_files

- `../sdd-kit-3/AGENTS.md`, this card, `~/.claude/skills/dellm/SKILL.md` (for commit 1)
- `web/app/App.tsx` (all of it), `.dependency-cruiser.cjs`, `eslint-suppressions.json` (the `App.tsx` entry)

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The shell is zsh. Run every command in the foreground. Stage files by name; push after each commit.

## the commits, in this order

1. **Comments.** Rewrite `App.tsx`'s comments. Each comment states what the code beside it does, or a constraint the code cannot show, in the present tense. Remove the following, which `git log` and the BLACKBOARD hold:
   - sprint, UI-sprint and kernel-card numbers;
   - vocabulary versions and dates;
   - BLACKBOARD citations and quotations of the Architect;
   - what the code used to do.

   Keep the constraints themselves. Two examples:
   - the views other areas read are built from the committed state, never in `render`;
   - `editorStore.subscribe` chooses `forceUpdate` or `flushSync` by `committing`.

   Apply the dellm passes. Change no code. Commit: `web/app/App.tsx: comments state what the code does`.
2. **`web/app/window/types.ts`:**
   - `Armed`, `PickerHalf`, `SelKey`, `AppPane`, `Snapshots`, `TWEAK_PROPS`, `AppProps`, `AppState`, `newPaneFields`;
   - a new `AppHost` interface with one member, `snap(paneId: number): Snapshot | undefined`. Later cards add the members their collaborators use.

   `App` builds `private host: AppHost = { snap: (paneId) => this.snap(paneId) };`. Commit: `web/app/window/types.ts: the window's state types and its host, from the window`.
3. **`web/app/window/picker_options.ts`:** `ChoiceOption`, `GuidanceOption`, `ValueOption`, `GUIDANCE_OPTIONS`, `LENGTH_OPTIONS`, `TONE_OPTIONS`, `LENGTH_DEFAULT_AT`, `TONE_DEFAULT_AT`, unchanged. Commit: `web/app/window/picker_options.ts: the guidance, length and tone lists, from the window`.
4. **`web/app/window/pane_labels.ts`:** the methods `paneTitle`, `paneDriver` and `driverLabelOf` become exported functions:
   - `paneTitle(host: AppHost, pane: AppPane)`;
   - `paneDriver(host: AppHost, pane: AppPane)`;
   - `driverLabelOf(driver, snap)`.

   Each body is the method's with `this.snap` read as `host.snap`. `driverLabelOf` reads no `this`. Each of the nine calls `this.paneTitle(…)`, `this.paneDriver(…)` and `this.driverLabelOf(…)` becomes a call of the function, passing `this.host` where it takes one. Commit: `web/app/window/pane_labels.ts: the pane's title, driver and driver label, from the window`.
5. **The rule.** Add a forbidden rule to `.dependency-cruiser.cjs`: nothing under `web/app/window/` imports `web/app/App.tsx`. Give it a `comment` like the rule `controller-module-imports-controller`. Commit: `.dependency-cruiser.cjs: the window's modules never import the window`.

## the rules

- Commits 2 to 4 move code unchanged, with its comments. The only new text is:
  - each new module's one-line header comment, its imports and `export` keywords;
  - `AppHost` and the `host` field;
  - the three function signatures, and `this.snap` read as `host.snap`;
  - the nine changed calls.
- Write no comments of your own in commits 2 to 5.
- `App` keeps its state, its lifecycle methods and `render`.
- Entries in `eslint-suppressions.json` move with the code they hold, and the file's total, 2,069, does not change.
- `npm run cycles` reports no cycle; `.dependency-cruiser-known-violations.json` stays `[]`.
- If a check refuses a commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none new; no moved code emits a tag.

### Consumes

- none.

### Invariants

- The vocabulary is not modified.

## artifact contract

### Files created

- `web/app/window/types.ts`, `picker_options.ts`, `pane_labels.ts`

### Files modified

- `web/app/App.tsx`, `.dependency-cruiser.cjs`, `eslint-suppressions.json`

### Content assertions

- Commit 1: `uv run --project ../substrate python scripts/check_code_unchanged.py HEAD~1` exits 0. Afterwards, `grep -cE '(//|\*).*([Ss]print [0-9]|card [0-9]|20[0-9]{2}-[0-9]{2}-[0-9]{2}|BLACKBOARD|roadmap|K[0-9]{3})' web/app/App.tsx` prints 0 (95 lines match today).
- `grep -c "this\.\(paneTitle\|paneDriver\|driverLabelOf\)" web/app/App.tsx` prints 0 after commit 4.
- `grep -l 'from "\.\./App"' web/app/window/*.ts` prints nothing.

### Command exit codes

Before each commit, report each exit code: `npm run build`, `npm run cycles`, `npm run dup`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py`, `npm run test:unit`; all 0.

## observation contract

After the sprint, the Supervisor runs the gates that drive the moved code, each alone:
- the picker's lists and types: `model_half_starts_session`, `length_tone_rows`, `choose_folder_starts_session`, `ws_column_opens_down`;
- the labels: `one_top_bar`, `naming_sessions`, `model_chip_indicator`, `driver_chip_on_resume`;
- the panes: `pane_signals`, `split_returns_to_panes`.

### UI driving steps

- each gate's own.

### Expected log substrings

- each gate's pass line.

### Expected runtime signals

- each gate's.

### Expected screenshot / visual state

- none beyond the gates.

## done criteria

The five commits are pushed, the checks above return 0, and no background process is left running.

## notes

- You are the builder. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`. Write no attribution line. Do not run the gates: the Supervisor does.
- Your final message gives:
  - each commit's hash;
  - each command's exit code;
  - each file's line count;
  - the comment lines before and after commit 1;
  - anything in this card you found wrong.

## self-review checklist

- [x] Scope: one comment pass, three modules, one rule.
- [x] Methods made functions: `this.snap` read as `host.snap`, nothing else.
- [x] Targeted gates, run by the Supervisor.
- [ ] Sprint sweet spot: six files. Logged when the sprint closes.
