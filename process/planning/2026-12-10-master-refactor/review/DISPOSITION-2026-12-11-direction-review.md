# Disposition of the direction review, 2026-12-11

The review was run on the kit, the master plan and the last 80 commits. Each finding was checked against the files before it was applied (principle 8).

1. **No card checks the target (registry rows).** Verified: plan section 9 item 4 requires the row; cards 88-96 had none. Applied: each card now ends on a home-registry row per module (noun, decision, state), written into `WORKING_AGREEMENT.md` when the card merges.
2. **Stage 2 graded on size.** Recorded. The organize cards forbade trimming, but their trigger was the size check. Stage-3 cards grade on the registry row and the plan's tests; a line count is never a card's goal.
3. **B11 is a rewrite labelled a move, and runs too few tests.** Verified. Applied: sprint 93 does the pure moves only; sprint 100 is the rewrite, naming its specs. Every card now also runs the test files that import what it changes, as section 9 item 5 says.
4. **B8's failing test lands with its fix; no observation contract.** Verified: substrate tests X5's red tests pin B9, not B8. Applied: sprint 99 lands the test red; sprint 92 removes the marker and shows `substrate tail` with and without `--until-finalised`.
5. **The dual contract is absent from the cards.** Recorded. For a behaviour-preserving refactor the kit's technique 43 applies: each card closes with the existing tests and gates passing unchanged, and cards that change behaviour carry an observation contract (sprint 92). The refactor emits no new signals except through V1's vocabulary change.
6. **No home for agent-resolved decisions.** Open for the Architect: the BLACKBOARD is closed to the agent without their word. Until they rule, decisions are recorded in the sprint card's close and in this folder's `review/` files.
7. **Vocabulary 0.5-0.7 were declaration-only bumps.** Recorded; sprint 97 states it, and B9 sets the stamp to 0.8.
8. **Kit hard rule 6 (two files) broken by move cards.** Recorded: a move of one module into its parts is one concept; the cards that must land in one commit are named by ruling 21. The one-hour stop is the rescope trigger.
9. **T21 not landed.** Rejected: T21 is sprint 3, closed.
10. **Later-stage behaviour proof and the two-repository lock unowned.** Recorded for the stage-5 and stage-6 card writing.

## Added during stage 3, wave 1

- **Parallel moves collide on their callers.** The breakdown's `writes` column lists a move's source and target files but not the callers it repoints. B1 (85 importers) and B7 (202 importers) ran beside B2, B13 and B14a, and each conflicted on merge (15 and 8 files). From here, a card that repoints importers runs alone in its wave, after the cards before it have merged, as master section 10 requires for cards that write a common file.
- **Checks a card cannot run from its worktree.** The size, name and private-import checks read the main checkouts, so a card worktree cannot run them; three merges failed them. The merge runs them on the merged tree, and the fix lands in the merge before push.
- **The size, name and private-import checks read the working tree, not the commit.** One merge (B8) pushed a tree whose rename commit had failed its hook, because the checks read the uncommitted file. The merge commits before it checks.
