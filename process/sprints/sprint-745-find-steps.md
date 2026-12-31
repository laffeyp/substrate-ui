# Sprint 745 — find in the transcript steps through its matches

```yaml
---
id: 745
status: pending
phase: menus and keys
pass_kind: behavior
plan: process/planning/2026-12-30-menus-and-keys/PLAN-2026-12-30-menus-and-keys-r2.md (card E; MK7)
design: https://claude.ai/artifact/MYb7G9zANo5R2KSc2H4cPz (artboard "Find in the transcript")
---
```

## scope

Plan r2, MK7: with the find box focused, ↓ goes to the next match and ↑ to the previous; the current match is marked and scrolled into view; the count reads "3 of 12". The Architect, 2026-12-30: "It tells you there's X matching lines, but then it doesn't … take you to them."

1. `src/renderer/surface/find.ts`: `FindState` gains `current: number` (0 when the query changes or find opens). New functions `nextMatch()` and `previousMatch()` move it by one, wrapping at either end, and emit a new signal `FIND_STEPPED` with `{ direction: "next" | "previous", index, total }` (a vocabulary addition, version up one patch, as card 743 did for 0.90).
2. `src/renderer/surface/FindBar.tsx`: the find input handles `ArrowDown` (next) and `ArrowUp` (previous), calling `preventDefault`. With a query and matches, the count reads `<current+1> of <total>` (e.g. "3 of 12"); with a query and none, "0 of 0"; with no query, the scope line as today. The stream scope keeps its count as today.
3. The transcript (where `findQuery()` marks matching lines today; find it with `git grep -n "findQuery()" src/renderer`): the line holding the current match gets a distinct mark (the editor's find in file marks its current match: copy that style, `src/renderer/editor/InspectorFind.tsx`) and is scrolled into view, centred, on every step.

## context_files

- `../sdd-kit-3/AGENTS.md`; the plan; `src/renderer/surface/find.ts`; `src/renderer/surface/FindBar.tsx`; `src/renderer/editor/InspectorFind.tsx`; each file that calls `findQuery()`; the vocabulary files card 743 changed (`git show 60513d7d --stat`); `harness/shakeout/find_counts_transcript.ts`.

## tests

- Red first, spec: `nextMatch`/`previousMatch` wrap; `current` resets on a new query; the count text for 0, 1 and 12 matches.
- Red first, gate `harness/shakeout/find_steps.ts`, built the way `find_counts_transcript.ts` is, registered in `harness/gate_index/window_gates.ts`: a session whose transcript holds one word three times; ⌘F, type the word; the count reads "1 of 3"; ↓ → "2 of 3" and the second matching line carries the current mark and is on screen; ↓ ↓ → "1 of 3" (wraps); ↑ → "3 of 3"; Esc closes find. `find_counts_transcript` still passes, with its expected text updated to the new count form.

## builder rules

- Read `../sdd-kit-3/AGENTS.md` in full first, then this card, then every file in `context_files` whole.
- Tests and gate first, shown red; then the code; only the tests for what the card changes; `npx tsc --noEmit -p .` and `-p harness`; the two gates; stage new files, then `uvx pre-commit run --files <changed files>`.
- No comments in code except a file's top description. Do not use `git stash`. Open or quit no app except the gate's own build. Commit nothing; do not write BLACKBOARD.md. Report each file changed, each command with its exit code and output tail (red runs included), and anything the card left undecided.

## done criteria

In the transcript's find, ↑ and ↓ move to each match in turn, marked and in view, and the count says which.
