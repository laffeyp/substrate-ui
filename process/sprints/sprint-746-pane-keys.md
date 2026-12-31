# Sprint 746 — ⌘1 to ⌘8 focus the panes; Assays moves to ⇧⌘A

```yaml
---
id: 746
status: pending
phase: menus and keys
pass_kind: behavior
plan: process/planning/2026-12-30-menus-and-keys/PLAN-2026-12-30-menus-and-keys-r2.md (card F; MK4, MK6)
design: https://claude.ai/artifact/MYb7G9zANo5R2KSc2H4cPz (artboard "The menus", Go and View)
---
```

## scope

1. `src/renderer/window/window_keys.ts`: ⌘1 … ⌘8 (plain ⌘, no other modifier, `ev.code` `Digit1` … `Digit8`) return a new action `{ kind: "focus-pane"; pane: n }`, everywhere, the editor included. ⌘3 no longer opens Assays. ⇧⌘A (`ev.code` `KeyA`) opens Assays.
2. `src/renderer/window/key_actions.ts`: `focus-pane` focuses pane n of the window's grid (`PaneGrid`; the order the grid numbers its panes) and puts the cursor in its input bar; a number with no pane does nothing and changes nothing.
3. `src/shared/commands.ts`: Go ▸ Pane 1 … Pane 8 get accelerators `CmdOrCtrl+1` … `CmdOrCtrl+8` and the `focus-pane` action, enabled only for panes that exist (the window's menu state gains the pane count); View ▸ Assays gets `CmdOrCtrl+Shift+A`.
4. Every test, gate and document that presses or names ⌘3 for Assays moves to ⇧⌘A (`git grep -n "Meta+3\|⌘3" -- src harness WORKING_AGREEMENT.md`).

## context_files

- `../sdd-kit-3/AGENTS.md`; the plan; `src/renderer/window/window_keys.ts`; `src/renderer/window/key_actions.ts`; `src/renderer/window/pane_grid.ts`; `src/renderer/surface/tiling.ts`; `src/shared/commands.ts`; `src/shared/menu_state.ts`; `src/renderer/window/menu_state_sender.ts`; each file the grep in step 4 finds; `harness/shakeout/menu_layout.ts`; `harness/gate_index/window_gates.ts`.

## tests

- Red first, spec in `window_keys`: ⌘1 … ⌘8 give `focus-pane` 1 … 8; ⌘9 gives nothing; ⌘3 is not Assays; ⇧⌘A is.
- Red first, gate `harness/shakeout/pane_keys.ts`, built the way `menu_layout.ts` is, registered beside it: split to three panes; ⌘2 focuses pane 2 and its input bar takes typed text; ⌘3 pane 3; ⌘5 changes nothing; Go ▸ Pane 4 … 8 are disabled and Pane 1 … 3 enabled; ⇧⌘A opens Assays and again closes it.

## builder rules

- Read `../sdd-kit-3/AGENTS.md` in full first, then this card, then every file in `context_files` whole.
- Tests and gate first, shown red; then the code; only the tests for what the card changes, plus each gate step 4 touches; `npx tsc --noEmit -p .` and `-p harness`; stage new files, then `uvx pre-commit run --files <changed files>`.
- No comments in code except a file's top description. Do not use `git stash`. Open or quit no app except the gate's own build. Commit nothing; do not write BLACKBOARD.md. Report each file changed, each command with its exit code and output tail (red runs included), and anything the card left undecided.

## done criteria

⌘1 to ⌘8 put you in panes 1 to 8, and Assays opens on ⇧⌘A.
