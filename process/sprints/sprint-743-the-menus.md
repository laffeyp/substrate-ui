# Sprint 743 — the menus as laid out

```yaml
---
id: 743
status: pending
phase: menus and keys
pass_kind: behavior
plan: process/planning/2026-12-30-menus-and-keys/PLAN-2026-12-30-menus-and-keys-r2.md (card C; MK3)
design: https://claude.ai/artifact/MYb7G9zANo5R2KSc2H4cPz (artboard "The menus")
---
```

## scope

Plan r2, card C. The menus hold the items of plan r2 section 2, in that order, as the canvas's "The menus" artboard shows, with no Find Next or Find Previous (find steps with ↑ and ↓ in its own box) and with Help ▸ Keyboard Shortcuts. No key changes in this card (⌘3 stays Assays until the pane-keys card).

1. `src/shared/commands.ts` gains an entry for each item the canvas adds that has no command yet: Go ▸ Pane 1…8 (no action yet: disabled until the pane-keys card), View ▸ Command Palette… (disabled until the palette card), Help ▸ Keyboard Shortcuts (disabled until the shortcuts card), Help ▸ Substrate Website (opens `https://substrate-ui.org` in the default browser through `shell.openExternal`), Session ▸ Model…, Thinking…, Rename…, End Session (each puts `/model `, `/think `, `/name ` or `/exit` into the focused pane's input bar and focuses it; disabled when the focused pane has no session), Session ▸ Interrupt and Stop After This Tool (run the `interrupt` action, hard and soft; disabled when no turn is running).
2. `src/main/menu.ts` builds the menus from `COMMANDS`, grouped by `menu`, in plan r2's order and with its separators: the app menu titled "Substrate"; File; Edit (with Find ▸ Find, Replace, Search Workspace); View (show and hide items are `type: "checkbox"`; Editor Layout ▸ and Reveal ▸ submenus); Go; Session; Window (Minimize, Zoom, Bring All to Front); Help (Keyboard Shortcuts, Substrate Website, Developer ▸ Reload, Toggle Developer Tools). Reload and Toggle Developer Tools leave View.
3. The window tells the main process its state with a new preload call `native.menuState(state)`, sent on every change of: the view (panes, editor), the focus inside the editor (tree, code, terminal), whether the focused pane has a session, whether its turn is running, and whether Meta, Assays, the editor, expanded tool output and open thinking are on. The main process sets `enabled` on every item by its entry's `when`, and `checked` on the checkboxes.
4. The vocabulary entry for `MENU_COMMAND_SENT` says it is sent for a command or a key, with its emit site the menu's `post`; the vocabulary version goes up by one patch, as `src/renderer/vocabulary/signals/versions/current.json`'s process requires.

## context_files

- `../sdd-kit-3/AGENTS.md`; the plan; `src/shared/commands.ts`; `src/main/menu.ts`; `src/preload/index.ts`; `src/renderer/window/key_actions.ts`; `src/renderer/window/window_commands.ts`; `src/renderer/app/App.tsx`; `src/renderer/controller/input/slash_commands.ts` (how the input bar is filled); `src/renderer/vocabulary/signals/versions/current.json` and how a version is bumped (`git log -3 -- src/renderer/vocabulary`); `harness/shakeout/menu_keys_shown.ts`; `harness/gate_index/window_gates.ts`.

## tests

- Red first, gate `harness/shakeout/menu_layout.ts`, built the way `menu_keys_shown.ts` is, registered beside it: in the built app the menu bar's titles and each menu's items, in order, equal plan r2 section 2 (minus Find Next and Find Previous, plus Keyboard Shortcuts); with no session, Session ▸ Model… is disabled; after a session starts it is enabled and clicking it leaves `/model ` in the input bar; outside the editor Quick Open… is disabled; opening Meta ticks View ▸ Meta.
- Red first, spec: `enabled` and `checked` for a given window state, for every entry.

## builder rules

- Read `../sdd-kit-3/AGENTS.md` in full first, then this card, then every file in `context_files` whole.
- Tests and gate first, shown red; then the code; only the tests for what the card changes; `npx tsc --noEmit -p .` and `-p harness`; the three menu gates (`menu_commands`, `menu_keys_shown`, the new one) and `menu_commands_agree`; stage new files, then `uvx pre-commit run --files <changed files>`.
- No comments in code except a file's top description. Do not use `git stash`. Open or quit no app except the gate's own build. Commit nothing; do not write BLACKBOARD.md. Report each file changed, each command with its exit code and output tail (red runs included), and anything the card left undecided.

## done criteria

The menus are those of the canvas, each item greyed where it does nothing and ticked where it shows something.
