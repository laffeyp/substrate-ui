# Sprint 744 — every key pressed in the built app

```yaml
---
id: 744
status: withdrawn; every key already has a gate that presses it in the built app, and each passed on 2026-12-31 at 60513d7d: reveal_keys (⌘] ⌘[ ⇧⌘] ⇧⌘[ ⌘T), tool_output_toggle (⌘E), editor_folds (⌥⌘L ⌥⌘R ⌘J), find_counts_transcript (⌘F), reveal_timing (⌘. ⇧⌘.); research r2's "0 gates" counted action names, not key presses
phase: menus and keys
pass_kind: test
plan: process/planning/2026-12-30-menus-and-keys/PLAN-2026-12-30-menus-and-keys-r2.md (card D; MK9)
---
```

## scope

Plan r2, card D. The Architect, 2026-12-30: "I don't think command t does anything … How much of this is just mush that doesn't do anything?" Research r2 section 2 lists the keys no gate presses: ⌘E, ⌘T, ⌘. and ⇧⌘., ⌘] and ⌘[ (⇧ for thinking), ⌘F outside the editor, ⌥⌘L, ⌥⌘R, ⌘J.

1. One gate, `harness/shakeout/keys_do_what_they_say.ts`, registered in `harness/gate_index/window_gates.ts`, built the way the existing gate closest to each check is (find them with `ls harness/shakeout | grep -i -E "thinking|tool_output|reveal|fold|find|collapse"`). For each key it presses the key with Playwright and checks what changes on the screen, by the DOM:
   - ⌘E: with tool rows on screen, they go from expanded to collapsed and back.
   - ⌘T: with thinking rows on screen, they go from open to shut and back.
   - ⌘. while a reply is being typed out: the typing stops (the shown text does not grow for 500 ms); again: it resumes. ⇧⌘.: the whole reply shows at once.
   - ⌘] and ⌘[: the reveal speed setting goes up and down by 10; ⇧⌘] and ⇧⌘[ the thinking speed.
   - ⌘F outside the editor: the find bar opens; Esc closes it.
   - ⌥⌘L, ⌥⌘R, ⌘J in the editor: the left column, the right column and the bottom panel fold and unfold.
   The session that shows tool rows, thinking rows and a reply being typed out is the one the closest existing gate already uses; use the same driver and fixture.
2. A key whose check fails is not fixed in this card. The gate reports it by name; the builder reports each failing key, what the code does on that key (file and line) and what the screen shows. Fixes are the next card.

## context_files

- `../sdd-kit-3/AGENTS.md`; the plan; `process/planning/2026-12-30-menus-and-keys/RESEARCH-2026-12-30-menus-and-keys-r2.md` section 2; `src/renderer/window/window_keys.ts`; `src/renderer/window/key_actions.ts`; `src/renderer/display_settings/tool_output_mode.ts`; `src/renderer/surface/viewer_settings.ts`; `src/renderer/views/transcript/text_reveal.ts`; the existing gates the scope names; `harness/gate_index/window_gates.ts`.

## builder rules

- Read `../sdd-kit-3/AGENTS.md` in full first, then this card, then every file in `context_files` whole.
- Change no product code. Run the new gate; `npx tsc --noEmit -p harness`; stage the new file, then `uvx pre-commit run --files <changed files>`.
- No comments in code except a file's top description. Do not use `git stash`. Open or quit no app except the gate's own build. Commit nothing; do not write BLACKBOARD.md. Report each key with pass or fail, each command with its exit code and output tail, and anything the card left undecided.

## done criteria

Every key the window has today is pressed in the built app by a gate, and each one that does not do what it says is named.
