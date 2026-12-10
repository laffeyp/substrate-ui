---
id: 42
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 42 — the editor's comments, and the moves that end its four import cycles

## scope

`web/app/editor/Centre.tsx` (1,186 lines) and `web/app/editor/EditorView.tsx` (422) get their comments rewritten. Then the tab actions move to a new `web/app/editor/tabs.ts`, and `EditorView.tsx`'s six layout actions to a new `web/app/editor/layout.ts`. After the moves, `npm run cycles` reports no cycle, and `.dependency-cruiser-known-violations.json` holds an empty list. These are batches F0 and F1 of the breakdown (plan section 3.5). Behaviour does not change.

## prerequisites

- chain D closed

## context_files

- `../sdd-kit-3/AGENTS.md`, this card, `~/.claude/skills/dellm/SKILL.md` (for commits 1 and 2)
- `web/app/editor/Centre.tsx` and `web/app/editor/EditorView.tsx` (all of each), `.dependency-cruiser.cjs`, `.dependency-cruiser-known-violations.json`

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`; Python tools run through `uv run --project ../substrate`. The shell is zsh. Run every command in the foreground. Stage files by name; push after each commit.

## the commits, in this order

1. **Comments in `Centre.tsx`.** Rewrite the file's comments. Each comment states what the code beside it does, or a constraint the code cannot show (a platform's behaviour, a measured bound, an order that must hold), in the present tense. Remove the following, which `git log` and the BLACKBOARD hold:
   - sprint, card and roadmap numbers;
   - dates and BLACKBOARD citations;
   - quotations of the Architect;
   - what the code used to do.

   Keep the constraints themselves. Three examples:
   - CodeMirror is mounted in a shadow root because of the page's `style-src`;
   - the read effect is a layout effect, so a kept tab's text is placed before the paint;
   - `EDITOR_FILE_SHOWN` is queued in a microtask, so it is written after the editor's opening record.

   Apply the dellm passes. Change no code. Commit: `web/app/editor/Centre.tsx: comments state what the code does`.
2. **Comments in `EditorView.tsx`**, the same way. Commit: `web/app/editor/EditorView.tsx: comments state what the code does`.
3. **`web/app/editor/tabs.ts`:** move `openFile`, `splitGroup`, `moveTab`, `TAB_TYPE` and `showMarkdown` from `Centre.tsx`. Unchanged, with their comments. The importers follow:
   - `links.ts`, `FileTree.tsx`, `LeftTabs.tsx`, `Search.tsx` and `QuickOpen.tsx` (`openFile`);
   - `EditorView.tsx` (`moveTab`, `TAB_TYPE`);
   - `web/app/App.tsx` (`splitGroup`).

   `Centre.tsx` imports what it still calls from `tabs.ts`. Commit: `web/app/editor/tabs.ts: the tab actions, from the centre`.
4. **`web/app/editor/layout.ts`:** move `Column`, `foldColumn`, `toggleDock`, `toggleSwap`, `toggleMetaPane`, `openSeq` and `toggleFocus` from `EditorView.tsx` (lines 49–93 and 147–178 before commit 2). Unchanged, with their comments. The importers follow:
   - `Inspector.tsx` (`openSeq`);
   - `Search.tsx` (`foldColumn`);
   - `web/app/App.tsx` (`foldColumn`, `toggleDock`, `toggleFocus`, `toggleMetaPane`, `toggleSwap`).

   `EditorView.tsx` imports what it still calls. Commit: `web/app/editor/layout.ts: the editor's layout actions, from the editor view`.
5. **The cycles.** Write the known violations again with `npx depcruise-baseline web electron harness > .dependency-cruiser-known-violations.json`; the file then holds `[]`. Add a forbidden rule to `.dependency-cruiser.cjs`: no `.ts` file under `web/app/editor/` imports a `.tsx` file. Give it a `comment` like the rule `controller-module-imports-controller`. Commit: `.dependency-cruiser.cjs: no editor module imports a component; the editor's cycles are gone`.

## the rules

- Commits 3 and 4 move code unchanged, with its comments. The only new text is each new module's one-line header comment and its import lines.
- Write no comments of your own in commits 3 to 5.
- `closeFile` and `closeFocusedGroup` stay in `Centre.tsx`. They write the buffer registry (`SHOWN`, `storeSession`, `bufferKey`), which stays in `Centre.tsx` until `buffers.ts` exists. Moved now, `tabs.ts` would import `Centre.tsx` while `Centre.tsx` imports `tabs.ts`.
- `tabs.ts` and `layout.ts` import nothing from a `.tsx` file.
- Entries in `eslint-suppressions.json` move with the functions they hold, and the file's total does not rise.
- If a check refuses a commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none new. Every tag the moved functions emit stays unchanged: `EDITOR_FILE_OPENED`, `EDITOR_GROUP_OPENED`, `EDITOR_TAB_MOVED`, `EDITOR_GROUP_CLOSED`, `EDITOR_MARKDOWN_SHOWN`, `EDITOR_KEY_REFUSED`, `EDITOR_COLUMN_FOLDED`, `EDITOR_FOCUS_SET`, `EDITOR_DOCK_SET`, `EDITOR_SIDES_SWAPPED`, `EDITOR_INSPECTOR_SWAPPED`.

### Consumes

- none.

### Invariants

- The vocabulary is not modified.

## artifact contract

### Files created

- `web/app/editor/tabs.ts`, `web/app/editor/layout.ts`

### Files modified

- `web/app/editor/Centre.tsx`, `web/app/editor/EditorView.tsx`, `links.ts`, `FileTree.tsx`, `LeftTabs.tsx`, `Search.tsx`, `QuickOpen.tsx`, `Inspector.tsx`, `web/app/App.tsx`, `.dependency-cruiser.cjs`, `.dependency-cruiser-known-violations.json`, `eslint-suppressions.json`

### Content assertions

- Commits 1 and 2: `uv run --project ../substrate python scripts/check_code_unchanged.py HEAD~1` exits 0.
- After commit 2, `grep -cE '(//|\*).*([Ss]print [0-9]|card [0-9]|20[0-9]{2}-[0-9]{2}-[0-9]{2}|BLACKBOARD|roadmap)' web/app/editor/Centre.tsx web/app/editor/EditorView.tsx` prints 0 for each file (133 lines match today).
- After commit 5, `.dependency-cruiser-known-violations.json` holds `[]`, and `grep -nE 'from "\./[A-Z]' web/app/editor/*.ts` prints nothing.

### Command exit codes

Before each commit, report each exit code: `npm run build`, `npm run cycles`, `npm run dup`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py`, `npm run test:unit`; all 0.

## observation contract

After the sprint, the Supervisor runs the gates that drive the moved actions, each alone:
- the tabs: `editor_groups`, `editor_markdown_links`, `editor_tree`, `editor_quick_open`, `editor_search`, `editor_left_tabs`;
- the layout: `editor_layout`, `editor_resize`, `editor_meta_pane`, `editor_inspector`, `editor_focus_switches`.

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
  - each file's line count before and after;
  - the comment lines before and after commits 1 and 2;
  - anything in this card you found wrong.

## self-review checklist

- [x] Scope: two comment passes, two moves, one rule; the public names unchanged.
- [x] Targeted gates for the moved actions, run by the Supervisor.
- [x] The cycle check: each of the four known cycles runs through `openFile`, `openSeq` or `foldColumn`, and all three leave a `.tsx` file.
- [ ] Sprint sweet spot: fourteen files. Logged when the sprint closes.
