# Disposition of the second direction review, 2026-12-11

1. **Size baselines raised by 1-2 lines.** Rejected. The Architect ruled on 2026-12-11 that one or two import lines from a move are fine ("One or two lines is fine… Just continue"). Each rise is recorded in its card's close (sprints 93, 110, 111).
2. **The home registry kept stale rows.** Verified and applied: substrate's registry now has one row per thing at its current home (commit `57502c70`): `record.py`, `runstate.py`, the `kernel/event.py` manifest row, the second `on_failure` row, the duplicate Protocol, View, composition, follower and termination rows, the 0.3 vocabulary pointer and the "public API removed" row are gone or rewritten. From here a card that moves a module edits the row it replaces, not only appends.
3. **Vocabulary 0.8 declared, stamp 0.4, a comment saying 0.7.** The comment is corrected (`57502c70`). The 0.4 stamp is the plan's: B9 sets it to 0.8, and B9 closes stage 3.
4. **The public API and `ExternalEvent` have no cards.** Applied: B10 (`ExternalEvent`) is carded as sprint 112 and runs after sprint 100; B15 and B16 follow. Plan section 8 lists the API first, the breakdown's waves put it last because B16 needs B15's names; the breakdown governs order.
5. **No home for agent-resolved decisions.** Still open for the Architect; card closes and these dispositions hold them meanwhile.
6. **Rebase cards and hard rule 6.** Recorded; the stage-5 registry and session-topology splits are to be carded in parts.
