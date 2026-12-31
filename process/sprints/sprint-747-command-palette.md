# Sprint 747 — the command palette

```yaml
---
id: 747
status: pending
phase: menus and keys
pass_kind: behavior
plan: process/planning/2026-12-30-menus-and-keys/PLAN-2026-12-30-menus-and-keys-r2.md (card G; MK5)
design: https://claude.ai/artifact/MYb7G9zANo5R2KSc2H4cPz (artboard "Command palette")
---
```

## scope

⇧⌘P opens a list of every command over the focused pane, as the canvas's "Command palette" artboard draws it: a box with a typed line at the top and rows below, each row the command's menu, its title and its key.

1. `src/renderer/window/window_keys.ts`: ⇧⌘P (`ev.code` `KeyP`, meta and shift, no alt) returns `{ kind: "command-palette" }` everywhere, the editor included (VS Code's own key there). `src/shared/commands.ts`: View ▸ Command Palette… gets `CmdOrCtrl+Shift+P` and this action and is enabled.
2. New component `src/renderer/surface/CommandPalette.tsx`, drawn in the dialog layer the Settings dialog uses (`src/renderer/window/Dialogs.tsx`, `dialog_state.ts`), styled as the artboard: the box `#26292e`, border `rgba(255,255,255,.09)`, radius 10px, shadow `0 18px 48px rgba(0,0,0,.5)`, width 520px, set 28px below the top of the focused pane over a dim `rgba(13,16,19,.55)`; the typed line with `›` in `#82a5c8`; rows 2.1 line-height, the lit row `#2e3138`, the menu name `#62676f` in a 58px column, the key in a small box (`#1a1c20`, border `rgba(255,255,255,.08)`, radius 4px). Keys show as macOS symbols (⌘ ⇧ ⌥ ⌃), made from each entry's accelerator.
3. It lists every entry of `COMMANDS` that the window's menu state enables now, in menu order. Typing narrows it to rows whose "menu title" contains the typed words, case ignored. ↑ and ↓ move the lit row, with the slash menu's rule of at most 12 rows visible and the lit row scrolled into view (`MENU_ROWS`, `slash_menu.ts`); ↵ runs the lit command through the path a menu click takes (`menu:command`, card 742); Esc or a click outside closes it.
4. A new signal `COMMAND_PALETTE_RAN` with `{ id }` when a command runs from it, and `COMMAND_PALETTE_OPENED`; vocabulary up one patch with a proposal entry, as 0.92 was.

## context_files

- `../sdd-kit-3/AGENTS.md`; the plan; `src/shared/commands.ts`; `src/shared/menu_state.ts`; `src/renderer/window/window_keys.ts`; `src/renderer/window/key_actions.ts`; `src/renderer/window/Dialogs.tsx`; `src/renderer/window/dialog_state.ts`; `src/renderer/window/SettingsDialog.tsx`; `src/renderer/surface/input/slash_menu.ts`; `src/renderer/surface/input/InputBar.tsx`; the vocabulary files 0.92 changed (`git show 632c85cd --stat`); `harness/shakeout/menu_layout.ts`; `harness/gate_index/window_gates.ts`.

## tests

- Red first, spec: the filter and the accelerator-to-symbols text (`CmdOrCtrl+Shift+E` → `⇧⌘E`).
- Red first, gate `harness/shakeout/command_palette.ts`, built the way `menu_layout.ts` is, registered beside it: ⇧⌘P opens it; typing "meta" leaves View ▸ Meta lit; ↵ opens Meta and closes the palette; ⇧⌘P, "split right", ↵ splits the pane; ⇧⌘P, Esc closes it with nothing run; View ▸ Command Palette… opens it.

## builder rules

- Read `../sdd-kit-3/AGENTS.md` in full first, then this card, then every file in `context_files` whole.
- Tests and gate first, shown red; then the code; only the tests for what the card changes; `npx tsc --noEmit -p .` and `-p harness`; the new gate, `menu_layout` and `menu_keys_shown`; stage new files, then `uvx pre-commit run --files <changed files>`.
- No comments in code except a file's top description. Do not use `git stash`. Open or quit no app except the gate's own build. Commit nothing; do not write BLACKBOARD.md. Report each file changed, each command with its exit code and output tail (red runs included), and anything the card left undecided.

## done criteria

⇧⌘P lists every command with its key, narrows as you type, and runs the one you pick.
