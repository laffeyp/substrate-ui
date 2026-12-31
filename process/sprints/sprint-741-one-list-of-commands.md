# Sprint 741 — one list of commands

```yaml
---
id: 741
status: pending
phase: menus and keys
pass_kind: refactor
plan: process/planning/2026-12-30-menus-and-keys/PLAN-2026-12-30-menus-and-keys-r2.md (card A; MK1)
design: https://claude.ai/artifact/MYb7G9zANo5R2KSc2H4cPz
---
```

## scope

Plan r2, card A. No behaviour changes: every menu item and every key does exactly what it does today.

1. New file `src/shared/commands.ts`, the one list of commands. Each entry:
   ```ts
   export interface Command {
     id: string;            // the menu command or the KeyAction kind it runs, e.g. "toggle-meta", "split-right"
     title: string;         // the menu item's words, e.g. "Meta", "Split Right"
     menu: "app" | "file" | "edit" | "view" | "go" | "session" | "window" | "help";
     key: string | null;    // Electron accelerator form, e.g. "CmdOrCtrl+M", "CmdOrCtrl+Shift+E"; null for none
     when: "always" | "editor" | "editor-code" | "editor-tree" | "outside-editor" | "running";
   }
   export const COMMANDS: readonly Command[];
   ```
   It holds one entry for every item in `src/main/menu.ts` that has an id (`menu-…`), and one for every `KeyAction` kind in `src/renderer/window/window_keys.ts` except the list and menu keys (`records`, `picker`, `language`, `menu`, `close-menu`, `close-find`, `close-dialog`, `close-cards`, `close-surface`). Its `key` is the key `window_keys.ts` or `menu.ts` uses today (research r2, section 2), its `menu` and `title` those of plan r2 section 2.
2. `src/main/menu.ts` takes each id'd item's `label` from `COMMANDS` (by id), nothing else. Accelerators stay exactly as today (card B changes them).
3. A spec, `src/shared/__tests__/commands.spec.ts`: every `KeyAction` kind (except the list above) and every `MenuCommand` has exactly one entry; ids are unique; every `key` parses as an accelerator (`/^(CmdOrCtrl|Shift|Alt|Ctrl)(\+(CmdOrCtrl|Shift|Alt|Ctrl))*\+.+$/` or a bare `Escape`).

## context_files

- `../sdd-kit-3/AGENTS.md`; the plan above; `src/main/menu.ts`; `src/shared/menu_commands.ts`; `src/renderer/window/window_keys.ts`; `src/renderer/window/key_actions.ts`; `src/renderer/window/window_commands.ts`; `src/preload/index.ts`.

## tests

- Red first: the spec above, failing because `commands.ts` does not exist.

## observation contract

- `npx tsx harness/run_gates.ts --names menu_commands` passes unchanged (the menu's labels and commands are as before).

## builder rules

- Read `../sdd-kit-3/AGENTS.md` in full first, then this card, then every file in `context_files` whole.
- Tests first, shown red; then the code; only the tests for what the card changes (the new spec, `src/main` and `window` specs that name the menu); `npx tsc --noEmit -p .` and `-p harness`; the `menu_commands` gate; stage new files, then `uvx pre-commit run --files <changed files>`.
- No comments in code except a file's top description. Do not use `git stash`. Open or quit no app except the gate's own build. Commit nothing; do not write BLACKBOARD.md. Report each file changed, each command with its exit code and output tail (the red run included), and anything the card left undecided.

## done criteria

Every command the window has is in `src/shared/commands.ts`, and the menu takes its words from it, with nothing changed for the user.
