---
id: 45
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 45 — the centre's hooks, and `Follow.tsx`

## scope

`web/app/editor/Centre.tsx` (539 lines) keeps the component: its refs and stores, the settings effects, the registrations, the byte buffer and the markup. Its four jobs move to `web/app/editor/centre/`:
- `context.ts`, the shared refs and helpers;
- `extensions.ts`, the buffer's extensions and update listener;
- `use_save.ts`, the save, the conflict's choice and undo routing;
- `use_find.ts`, the find;
- `use_shown_file.ts`, placing a file in the view, parking it, and the read effect.

`EditorView.tsx`'s `Follow` component and `foldFor` move to `web/app/editor/Follow.tsx`. This is batch F4 of the breakdown (plan section 3.5). Behaviour does not change. React calls the effects in the same order as today, so the read effect is still a layout effect, placed before the paint.

## prerequisites

- sprint 44 closed

## context_files

- `../sdd-kit-3/AGENTS.md`, this card
- `web/app/editor/Centre.tsx` and `web/app/editor/EditorView.tsx` (all of each), `eslint-suppressions.json` (their entries)

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The shell is zsh. Run every command in the foreground. Stage files by name; push after each commit.

## how a body moves

A moved function's body stays byte-identical. A hook or factory takes one `CentreContext` and opens with one destructuring line, so the body reads the same names it read in `Centre`:
```
const { paneId, sessionId, editor, view, shown, host, key, unsaved, markUnsaved, against, takeJump, now } = ctx;
```
A hook destructures only the names it uses. A `const` the body declared in `Centre` (a ref, a state) is declared in the hook that alone uses it, by the same statement.

## the commits, in this order

1. **`web/app/editor/centre/context.ts`:** `export interface CentreContext` with the members in the destructuring line above, typed as they are in `Centre`. `Centre` builds `const ctx: CentreContext = { … }` after `against` and `takeJump` are declared. Only the interface and that one statement are new. Commit: `web/app/editor/centre/context.ts: what the centre's parts share`.
2. **`web/app/editor/centre/extensions.ts`:** `export function centreExtensions(ctx: CentreContext, recount: React.MutableRefObject<boolean>, outlineTimer: React.MutableRefObject<number | null>)`. It returns `{ configured, listener }`, holding `configured` and `listener` as they are. `Centre` keeps its `recount` and `outlineTimer` refs and calls it once per render where the two were declared. Commit: `web/app/editor/centre/extensions.ts: the buffer's extensions and update listener, from the centre`.
3. **`web/app/editor/centre/use_save.ts`:** `export function useSave(ctx)`. It holds `conflictCommand`, `[reloads, setReloads]`, `save`, `resolve` and `undoRedo`, and returns `{ save, resolve, undoRedo, reloads }`. `Centre` calls it before the read effect, which reads `reloads`. Commit: `web/app/editor/centre/use_save.ts: the save, the conflict's choice and undo routing, from the centre`.
4. **`web/app/editor/centre/use_find.ts`:** `export function useFind(ctx)`. It holds `findTimer`, `pendingFind`, `flushFind` and `findImpl`, and returns `findImpl`. Commit: `web/app/editor/centre/use_find.ts: the find, from the centre`.
5. **`web/app/editor/centre/use_shown_file.ts`:** `export function useShownFile(ctx, st, writes, reloads, listener, configured)`. It holds `shownLanded`, `[facts, setFacts]`, `placeView`, `park` and the `React.useLayoutEffect`, and returns `{ facts, park }`. `Centre` calls it where the layout effect stood, before every `React.useEffect`. Commit: `web/app/editor/centre/use_shown_file.ts: placing, keeping and reading the file shown, from the centre`.
6. **`web/app/editor/Follow.tsx`:** `HeldFold`, `foldFor` and `Follow` from `EditorView.tsx`, with `NO_ENVELOPES` if only they use it. `EditorView.tsx` imports `Follow`. Commit: `web/app/editor/Follow.tsx: the follow of a session's edits, from the editor view`.

## the rules

- Moved bodies are byte-identical. The only new text is:
  - each new module's one-line header comment, its imports and `export` keywords;
  - the `CentreContext` interface and `Centre`'s `ctx` statement;
  - each hook's signature, its destructuring line and its `return`;
  - `Centre`'s calls of the four.
- React calls the hooks' effects in today's order: the layout effect first, then the follow, jump, binding, matches, look, `MOUNTED`, focused-group and unmount effects. Only `useShownFile` holds an effect.
- No module under `centre/` imports `Centre.tsx`; `npm run cycles` reports no cycle; `.dependency-cruiser-known-violations.json` stays `[]`.
- Entries in `eslint-suppressions.json` move with the code they hold (`react-hooks/exhaustive-deps` among them), and the file's total, 2,069, does not change.
- Write no comments of your own.
- If a check refuses a commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none new. The moved code's tags, in the same order: `EDITOR_FILE_SHOWN`, `EDITOR_FILE_SAVED`, `EDITOR_SAVE_CONFLICTED`, `EDITOR_CONFLICT_RESOLVED`, `EDITOR_FIND_QUERIED`, `EDITOR_REPLACED`, `EDITOR_KEY_REFUSED`, `EDITOR_FOLLOW_MARKED`, `EDITOR_FOLLOW_CONFIRMED`, `EDITOR_FOLLOW_WITHDRAWN`.

### Consumes

- none.

### Invariants

- The vocabulary is not modified.
- `EDITOR_FILE_SHOWN` is still queued in a microtask after placement (invariant S11).

## artifact contract

### Files created

- `web/app/editor/centre/context.ts`, `extensions.ts`, `use_save.ts`, `use_find.ts`, `use_shown_file.ts`; `web/app/editor/Follow.tsx`

### Files modified

- `web/app/editor/Centre.tsx`, `web/app/editor/EditorView.tsx`, `eslint-suppressions.json`

### Content assertions

- `wc -l web/app/editor/Centre.tsx` under 260 after commit 5; every file under `web/app/editor/` under 500.
- `grep -c "useLayoutEffect\|useEffect" web/app/editor/centre/*.ts` prints 1 for `use_shown_file.ts` and 0 for the others.

### Command exit codes

Before each commit, report each exit code: `npm run build`, `npm run cycles`, `npm run dup`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py`, `npm run test:unit`; all 0.

## observation contract

After the sprint, the Supervisor runs the gates that drive the centre, each alone:
- placing and reading: `editor_open_speed`, `editor_centre`, `editor_quick_open`, `editor_search`, `editor_groups`, `editor_markdown_links`, `editor_bytes`, `editor_type_digits`, `editor_encodings`;
- the extensions: `editor_highlight`, `editor_selection_matches`, `editor_changes_unsaved`, `editor_unsaved_per_pane`, `editor_inspector`;
- the save and undo: `editor_save`, `editor_undo`, `editor_history`, `editor_editing`;
- the find: `editor_find`, `editor_find_and_close`;
- the follow: `editor_follow`, `editor_follow_per_pane`.

### UI driving steps

- each gate's own.

### Expected log substrings

- each gate's pass line.

### Expected runtime signals

- each gate's; `invariant_signals`' S11 holds in each.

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
  - `CentreContext` as written, and each hook's signature;
  - anything in this card you found wrong.

## self-review checklist

- [x] Scope: four hooks, one context, one component moved; `Centre`'s public props unchanged.
- [x] Effect order held: only the layout effect moves, and it stays first.
- [x] Targeted gates for each part, run by the Supervisor.
- [ ] Sprint sweet spot: nine files. Logged when the sprint closes.
