# Sprint 742 — every menu item shows its key

```yaml
---
id: 742
status: pending
phase: menus and keys
pass_kind: behavior
plan: process/planning/2026-12-30-menus-and-keys/PLAN-2026-12-30-menus-and-keys-r2.md (card B; MK2)
design: https://claude.ai/artifact/MYb7G9zANo5R2KSc2H4cPz (artboard "The menus")
---
```

## scope

Plan r2, card B. VS Code's pattern (research r2, section 5): the menu item carries the key; when the key fires the item, the main process hands the key back to the window, which decides what it means where the focus is; a click runs the command.

1. `src/main/menu.ts`: every item with an id takes `accelerator` from `COMMANDS` (`src/shared/commands.ts`). Its click handler: if `event.triggeredByAccelerator`, send `menu:key` with the accelerator string; else send `menu:command` with the command id. The comment in the file's header about keys that "compete" is replaced by one line naming this pattern.
2. `src/preload/index.ts`: listens on `menu:key` and `menu:command` and exposes `onMenuKey(cb)` and `onMenuCommand(cb)` on `window.native`, as the per-word listeners are today; the per-word `menu:<word>` channels go.
3. Renderer: `menu:key` builds a key press from the accelerator (`CmdOrCtrl` → metaKey, `Shift`, `Alt`, `Ctrl`; the last part is the key) and runs it through `KeyActions.press`, the same path a real key press takes, so the focus decides. `menu:command` runs the command by id: a `MenuCommand` through `WindowCommands.run`, any other id through the `KeyAction` it names.
4. Keys pressed in the window keep working as today. A key that the window acts on fires its action once, not twice.

## context_files

- `../sdd-kit-3/AGENTS.md`; the plan; `src/shared/commands.ts`; `src/main/menu.ts`; `src/preload/index.ts`; `src/renderer/surface/menu_commands.ts`; `src/renderer/window/window_commands.ts`; `src/renderer/window/key_actions.ts`; `src/renderer/window/window_keys.ts`; the renderer file that subscribes to `onMenuCommand` (find it with `git grep -n onMenuCommand src/renderer`); `harness/shakeout/menu_commands.ts`; `harness/gate_index/window_gates.ts`.

## tests

- Red first, spec: an accelerator string becomes the key press `windowKey` expects (`CmdOrCtrl+Shift+E` → meta, shift, key "e"), for every accelerator in `COMMANDS`.
- Red first, gate `harness/shakeout/menu_keys_shown.ts`, built the way `harness/shakeout/menu_commands.ts` is, registered beside it: in the built app, every menu item with an id has the accelerator its entry in `COMMANDS` gives; clicking View ▸ Meta opens Meta; pressing ⌘M in the window opens Meta once (one `VIEW_CHANGED` signal, not two).

## builder rules

- Read `../sdd-kit-3/AGENTS.md` in full first, then this card, then every file in `context_files` whole.
- Tests and gate first, shown red; then the code; only the tests for what the card changes; `npx tsc --noEmit -p .` and `-p harness`; the `menu_commands` and new gates; stage new files, then `uvx pre-commit run --files <changed files>`.
- No comments in code except a file's top description. Do not use `git stash`. Open or quit no app except the gate's own build. Commit nothing; do not write BLACKBOARD.md. Report each file changed, each command with its exit code and output tail (red runs included), and anything the card left undecided.

## done criteria

Every menu item shows its key, and the key and the click each do what they did before, once.
