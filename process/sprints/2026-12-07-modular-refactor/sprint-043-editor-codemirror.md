---
id: 43
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 43 — the centre's CodeMirror pieces in `web/app/editor/cm/`

## scope

Five modules move out of `web/app/editor/Centre.tsx` (1,117 lines) into a new folder `web/app/editor/cm/`. They hold the CodeMirror extensions the centre builds its buffers with: the look, the change marks, the find, the follow marks and the outline. A dependency-cruiser rule then holds the folder to importing only itself, `web/app/derive/` and CodeMirror. This is batch F2 of the breakdown (plan section 3.5). Behaviour does not change.

## prerequisites

- sprint 42 closed

## context_files

- `../sdd-kit-3/AGENTS.md`, this card
- `web/app/editor/Centre.tsx` (all of it), `.dependency-cruiser.cjs`, `eslint-suppressions.json` (the `Centre.tsx` entry)

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The shell is zsh. Run every command in the foreground. Stage files by name; push after each commit.

## the commits, in this order

Each commit moves code from `Centre.tsx` unchanged, with its comments, and exports what another module calls. `Centre.tsx` imports what it still uses.

1. **`web/app/editor/cm/look.ts`:**
   - the colours `ACCENT`, `ADDED` and `REMOVED`;
   - `languageOf`, `highlightFor`, `THEME`, `HIGHLIGHTS`, `GHOST`, `lookTheme`;
   - `PROSE`, `matchesFor`;
   - `CONF`, the four compartments;
   - `READ_ONLY`, `BYTE_TEXT`.

   `SUNK` and `CHOICE` stay: only the components use them. Commit: `web/app/editor/cm/look.ts: the code's look, languages and compartments, from the centre`.
2. **`web/app/editor/cm/change_marks.ts`:** `Hunk` (exported: the centre's reads use it), `Mark`, `Removed`, `marks`, `setHunks`, `hunkExtension`. It takes `ADDED` and `REMOVED` from `./look`. Commit: `web/app/editor/cm/change_marks.ts: the marks of lines changed against the base, from the centre`.
3. **`web/app/editor/cm/find.ts`:**
   - `FIND_CAP`, `findMatches`, `MATCH`, `CURRENT`, `findMarks`, `findCount`;
   - `FindSpec`, `FindChange`;
   - `setFindScope`, `SCOPE`, `scopeField`, `queryOf`, `caseReplacement`.

   `find` and `activeFind` stay in `Centre.tsx`: they are the focused group's handle, which moves with the other handles in a later card. `Inspector.tsx` takes `FindChange` from `./cm/find`. Commit: `web/app/editor/cm/find.ts: find and replace in a buffer, from the centre`.
4. **`web/app/editor/cm/follow_marks.ts`:** `setFollowMarks`, `FOLLOW_LINE`, `followField`, `followRanges`, `firstChange`. Commit: `web/app/editor/cm/follow_marks.ts: the marks of a session's edit in flight, from the centre`.
5. **`web/app/editor/cm/outline.ts`:** `OUTLINE_NODES`, `NAME_NODES`, `outlineOf`. Commit: `web/app/editor/cm/outline.ts: a buffer's outline, from the centre`.
6. **The rule.** Add a forbidden rule to `.dependency-cruiser.cjs`: a module under `web/app/editor/cm/` imports nothing under `web/` outside `web/app/editor/cm/` and `web/app/derive/`. Give it a `comment` like the rule `editor-module-imports-component`. Prove it fails on a planted import of `../../state/editor` in `cm/outline.ts`, then remove the plant. Commit: `.dependency-cruiser.cjs: the CodeMirror modules import only each other, the derivations and CodeMirror`.

## the rules

- Commits 1 to 5 move code unchanged, with its comments. The only new text is each new module's one-line header comment, its import lines and `export` keywords.
- Write no comments of your own.
- Entries in `eslint-suppressions.json` move with the functions they hold, and the file's total, 2,069, does not change.
- `npm run cycles` reports no cycle after each commit; `.dependency-cruiser-known-violations.json` stays `[]`.
- If a check refuses a commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none new; no moved function emits a tag.

### Consumes

- none.

### Invariants

- The vocabulary is not modified.

## artifact contract

### Files created

- `web/app/editor/cm/look.ts`, `change_marks.ts`, `find.ts`, `follow_marks.ts`, `outline.ts`

### Files modified

- `web/app/editor/Centre.tsx`, `web/app/editor/Inspector.tsx`, `.dependency-cruiser.cjs`, `eslint-suppressions.json`

### Content assertions

- `grep -rhoE 'from "[^"]+"' web/app/editor/cm/` prints only `./…`, `../../derive/…`, `@codemirror/…` and `@lezer/…` sources.
- `wc -l web/app/editor/Centre.tsx` under 900 after commit 5.

### Command exit codes

Before each commit, report each exit code: `npm run build`, `npm run cycles`, `npm run dup`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py`, `npm run test:unit`; all 0.

## observation contract

After the sprint, the Supervisor runs the gates that drive the moved extensions, each alone:
- the look: `editor_highlight`, `editor_highlight_seen`, `editor_base_colours`, `editor_selection_matches`;
- the change marks: `editor_centre`, `editor_changes_unsaved`;
- the find: `editor_find`, `editor_find_and_close`;
- the follow marks: `editor_follow`, `editor_follow_per_pane`;
- the outline: `editor_inspector`;
- `READ_ONLY` and `BYTE_TEXT`: `editor_bytes`, `editor_edit_any_file`.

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
  - the planted import's failure line;
  - anything in this card you found wrong.

## self-review checklist

- [x] Scope: five extension modules and one rule; no public name of `Centre.tsx` changes but `FindChange`'s home.
- [x] Targeted gates per module, run by the Supervisor.
- [x] No cycle: the `cm/` modules import nothing from `Centre.tsx`, and `find` stays with the centre's handles.
- [ ] Sprint sweet spot: nine files. Logged when the sprint closes.
