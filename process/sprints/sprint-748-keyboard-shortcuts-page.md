# Sprint 748 — Help ▸ Keyboard Shortcuts

```yaml
---
id: 748
status: pending
phase: menus and keys
pass_kind: behavior
plan: process/planning/2026-12-30-menus-and-keys/PLAN-2026-12-30-menus-and-keys-r2.md (card H; MK8)
design: https://claude.ai/artifact/MYb7G9zANo5R2KSc2H4cPz (artboard "Help ▸ Keyboard Shortcuts")
---
```

## scope

Help ▸ Keyboard Shortcuts opens a page listing every key, as the canvas's "Help ▸ Keyboard Shortcuts" artboard draws it: a dialog over the window, titled KEYBOARD SHORTCUTS, the keys in two columns, grouped under small headings, each row a description on the left and the key in a small box on the right.

1. `src/shared/commands.ts` gains `BOX_KEYS`: the keys that belong to a box rather than the window, each `{ group, title, keys }` in plain words, from research r2 section 3: the input bar (↵ send; ⇧↵ new line; Tab complete a slash command; ↑ ↓ earlier and later message), find in the transcript (↓ ↑ next and previous match; Esc close), Quick Open (↑ ↓ ↵ Esc; ⌘↵ open beside), the picker (↑ ↓ ← → ↵ Esc), the session (Esc interrupt; ⇧Esc stop after this tool; ⌃C interrupt in an empty box), and the code editor's vim and nano bindings by name only (one row each: "vim keys", "nano keys").
2. New component `src/renderer/window/KeyboardShortcutsDialog.tsx` in the dialog layer the Settings dialog uses (`Dialogs.tsx`, `dialog_state.ts`), in the Settings dialog's own style (`SettingsDialog.tsx`): the KEYBOARD SHORTCUTS heading; groups from `COMMANDS` by menu (only entries with an accelerator), then the `BOX_KEYS` groups; keys shown as macOS symbols with the palette's function (`command_palette.ts`). Esc or a click outside closes it and returns the cursor, as the palette does.
3. `src/shared/commands.ts`: Help ▸ Keyboard Shortcuts is enabled and opens it; it also runs from the palette.
4. A signal `KEYBOARD_SHORTCUTS_OPENED`; vocabulary up one patch with a proposal entry, as 0.93 was.

## context_files

- `../sdd-kit-3/AGENTS.md`; the plan; `process/planning/2026-12-30-menus-and-keys/RESEARCH-2026-12-30-menus-and-keys-r2.md` section 3; `src/shared/commands.ts`; `src/renderer/surface/command_palette.ts`; `src/renderer/window/Dialogs.tsx`; `src/renderer/window/dialog_state.ts`; `src/renderer/window/SettingsDialog.tsx`; the vocabulary files 0.93 changed (`git show HEAD --stat`); `harness/shakeout/command_palette.ts`; `harness/gate_index/window_gates.ts`.

## tests

- Red first, spec: every `COMMANDS` entry with an accelerator appears once; every `BOX_KEYS` group appears.
- Red first, gate `harness/shakeout/keyboard_shortcuts.ts`, built the way `command_palette.ts` is, registered beside it: clicking Help ▸ Keyboard Shortcuts opens the page; it shows "Meta" with "⌘M", "Pane 1" with "⌘1" and the input bar's "send" with "↵"; Esc closes it; ⇧⌘P, "keyboard", ↵ opens it.

## builder rules

- Read `../sdd-kit-3/AGENTS.md` in full first, then this card, then every file in `context_files` whole.
- Tests and gate first, shown red; then the code; only the tests for what the card changes; `npx tsc --noEmit -p .` and `-p harness`; the new gate, `command_palette` and `menu_layout`; stage new files, then `uvx pre-commit run --files <changed files>`.
- No comments in code except a file's top description. Do not use `git stash`. Open or quit no app except the gate's own build. Commit nothing; do not write BLACKBOARD.md. Report each file changed, each command with its exit code and output tail (red runs included), and anything the card left undecided.

## done criteria

Help ▸ Keyboard Shortcuts lists every key the app has, grouped and in plain words.
