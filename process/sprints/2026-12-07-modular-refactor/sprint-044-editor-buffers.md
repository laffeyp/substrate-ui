---
id: 44
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 44 — the editor's buffer registry, the focused group's handles, and the tab

## scope

Five modules move out of `web/app/editor/Centre.tsx` (851 lines):
- `buffers.ts`, the module-wide buffer registry;
- `active_group.ts`, the focused group's save, undo, find and buffer handles;
- `save_for_send.ts`, the save before a turn, registered at boot instead of on import;
- `selection_chip.ts`, the code's selection as a message chip;
- `Tab.tsx`, one tab of the tab row and its menu.

`closeFile` and `closeFocusedGroup` join `tabs.ts`, as the 2026-12-10 agent-resolved entry set. This is batch F3 of the breakdown (plan section 3.5). Behaviour does not change.

## prerequisites

- sprint 43 closed

## context_files

- `../sdd-kit-3/AGENTS.md`, this card
- `web/app/editor/Centre.tsx` and `web/app/editor/tabs.ts` (all of each), `web/reveal.ts`, `web/app/App.tsx` (its imports from `./editor/`), `web/app/editor/Search.tsx` and `Inspector.tsx` and `QuickOpen.tsx` (their imports), `eslint-suppressions.json` (the `Centre.tsx` entry)

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The shell is zsh. Run every command in the foreground. Stage files by name; push after each commit.

## the commits, in this order

Each commit moves code from `Centre.tsx` unchanged, with its comments, and exports what another module calls. The importers follow it, and `Centre.tsx` imports what it still uses. Two kinds of code change are allowed, each named below: a setter where `Centre.tsx` assigns a moved `let`, because a module cannot assign a binding it imports; and one statement made a function call.

1. **`web/app/editor/buffers.ts`:**
   - `FileFacts`, `BUFFERS`, `DISK`, `BASES`, `DIFFS`, `NO_DIFF`, `SHOWN`, `SHAS`, `WRITES`, `wrote`;
   - `lineEnd`, `ENDS`, `CODECS`, `WRITE_CODEC`, `codecOf`, `normal`;
   - `EDIT_LISTENERS`, `editNoted`, `onBufferEdit`, `BufferHandle`, `MOUNTED`, `mountedBuffer`;
   - `storeSession`, `bufferKey`, `changeTo`, `setUnsaved`, `unsavedBuffers`, `putBuffer`, `writeBuffer`.

   Two code changes:
   - `Centre.tsx`'s `storeSession = sessionId;` becomes `setStoreSession(sessionId);`, a one-line setter in `buffers.ts`.
   - The listener's statement `if (!editNoted) { editNoted = true; queueMicrotask(…); }` becomes `noteBufferEdit();`, a function in `buffers.ts` whose body is that statement.

   `Search.tsx` takes `onBufferEdit`, `putBuffer`, `unsavedBuffers` and `writeBuffer` from `./buffers`. Commit: `web/app/editor/buffers.ts: the buffer registry, from the centre`.
2. **`closeFile` and `closeFocusedGroup` into `tabs.ts`.** `tabs.ts` takes `SHOWN`, `storeSession` and `bufferKey` from `./buffers`; `App.tsx` imports both from `./editor/tabs`. Commit: `web/app/editor/tabs.ts: closing a tab and a group, from the centre`.
3. **`web/app/editor/active_group.ts`:** `activeFind` and `find`; `activeSave`, `HOOKS`, `SAVE_KEY`, `requestSave`; `historyStep`, `setHistoryStep`; `activeUndo`, `routeUndo`; `activeBuffer`.

   One code change: the `Centre` effect that sets the four handles. It reads today:
   ```
   activeSave = mine; activeUndo = undoRedo; activeFind = findImpl; activeBuffer = handle;
   return () => { if (activeSave === mine) { activeSave = null; activeUndo = null; activeFind = null; activeBuffer = null; } };
   ```
   It becomes `bindActiveGroup(mine, undoRedo, findImpl, handle); return () => releaseActiveGroup(mine);`. The two functions in `active_group.ts` hold those statements unchanged.

   The importers follow:
   - `Inspector.tsx`, `Search.tsx` and `QuickOpen.tsx` take `find` (and `setHistoryStep`) from `./active_group`;
   - `App.tsx` takes `requestSave` and `routeUndo` from it.

   Commit: `web/app/editor/active_group.ts: the focused group's save, undo, find and buffer, from the centre`.
4. **`web/app/editor/save_for_send.ts`:** `saveForSend`. Replace the import-time line `setBeforeTurn(saveForSend);` with an exported `installSaveBeforeSend()` whose body is that line. `web/reveal.ts` calls it once at boot, before the `App` mounts. Commit: `web/app/editor/save_for_send.ts: the save before a turn, installed at boot`.
5. **`web/app/editor/selection_chip.ts`:** `selectionChip`, `addSelection`. `App.tsx` takes `addSelection` from it. Commit: `web/app/editor/selection_chip.ts: the selection as a message chip, from the centre`.
6. **`web/app/editor/Tab.tsx`:** `tabMenu` and `Tab`. `MARKDOWN` goes to `tabs.ts`, exported, and both `Centre.tsx` and `Tab.tsx` import it. Commit: `web/app/editor/Tab.tsx: a tab and its menu, from the centre`.

## the rules

- Moved code is unchanged, with its comments. The only new text is:
  - each new module's one-line header comment, its import lines and `export` keywords;
  - the setter `setStoreSession`;
  - the functions `noteBufferEdit`, `bindActiveGroup`, `releaseActiveGroup` and `installSaveBeforeSend`, each holding the moved statements unchanged.
- Write no comments of your own.
- No `.ts` module imports a `.tsx` file; `npm run cycles` reports no cycle; `.dependency-cruiser-known-violations.json` stays `[]`.
- Entries in `eslint-suppressions.json` move with the code they hold, and the file's total, 2,069, does not change.
- If a check refuses a commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none new. The moved code's tags stay unchanged: `EDITOR_SAVED_FOR_SEND`, `EDITOR_SAVE_CONFLICTED`, `EDITOR_KEY_REFUSED`, `EDITOR_FILE_CLOSED`, `EDITOR_GROUP_CLOSED`, `EDITOR_CHIP_ADDED` (through `addFrom`), `CONTEXT_MENU_OPENED`.

### Consumes

- none.

### Invariants

- The vocabulary is not modified.
- The save before a turn is registered before the first turn can be sent.

## artifact contract

### Files created

- `web/app/editor/buffers.ts`, `active_group.ts`, `save_for_send.ts`, `selection_chip.ts`, `Tab.tsx`

### Files modified

- `web/app/editor/Centre.tsx`, `tabs.ts`, `Search.tsx`, `Inspector.tsx`, `QuickOpen.tsx`, `web/app/App.tsx`, `web/reveal.ts`, `eslint-suppressions.json`

### Content assertions

- `grep -n "setBeforeTurn" web/app/editor/*.ts*` prints one line, inside `installSaveBeforeSend` in `save_for_send.ts`.
- `wc -l web/app/editor/Centre.tsx` under 650 after commit 6.

### Command exit codes

Before each commit, report each exit code: `npm run build`, `npm run cycles`, `npm run dup`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py`, `npm run test:unit` (`before_turn.spec.ts` among them); all 0.

## observation contract

After the sprint, the Supervisor runs the gates that drive the moved code, each alone:
- the buffers: `editor_open_speed`, `editor_changes_unsaved`, `editor_unsaved_per_pane`, `editor_search`;
- the handles: `editor_save`, `editor_undo`, `editor_history`, `editor_find`, `editor_editing`, `editor_keys`;
- the save before a turn: `editor_save_on_send`;
- the chip: `editor_selection_chips`, `editor_chips`, `editor_context_menu`;
- the tab: `editor_groups`, `editor_left_tabs`, `editor_markdown_links`, `editor_drag_chips`.

### UI driving steps

- each gate's own.

### Expected log substrings

- each gate's pass line.

### Expected runtime signals

- each gate's.

### Expected screenshot / visual state

- none beyond the gates.

## done criteria

The six commits are pushed, the checks above return 0, and no background process is left running.

## notes

- You are the builder. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`. Write no attribution line. Do not run the gates: the Supervisor does.
- Your final message gives:
  - each commit's hash;
  - each command's exit code;
  - each file's line count;
  - the text of each new function named in the rules;
  - anything in this card you found wrong.

## self-review checklist

- [x] Scope: five modules and two functions into `tabs.ts`; the public names unchanged but their homes.
- [x] Each code change named: one setter, four functions holding moved statements.
- [x] Targeted gates per module, run by the Supervisor.
- [ ] Sprint sweet spot: thirteen files. Logged when the sprint closes.
