# DISPOSITION — review of the orchestration layer plan

*2026-12-10. One row per finding of `REVIEW-2026-12-10-master-refactor-orchestration.md`. Paths in
evidence are under `worktrees/modular-refactor/`; "plan" is the orchestration layer plan, "master"
the master plan.*

| # | Outcome | Evidence read | Reason |
|---|---|---|---|
| 1 | applied | plan 3.1 layers; plan 1.5 `bundles/guidance_level.py` row | `guidance_level` imports `drivers/model_class`; siblings under `\|` may not import each other. `drivers` is now its own layer below `bundles \| records \| workspace`. |
| 2 | applied | `substrate/src/substrate/session/vocabulary.py:190-191, 217, 251`; plan 1.1 | `SESSION_KINDS` is built from the Event classes, so it is a fact of the events, not of the name sets. It moves to `vocabulary/events.py`; `kinds.py` holds names only and never imports `events.py`. Mapping row and O-2 amended. |
| 3 | applied | `substrate/src/substrate/session/transcript.py` import `..language.token_count`; `language_view.py:20-21`; master:80 | Ruling 3 settles token counting in the agent library and the program's language settings in `orchestration/language/`. Added `language/settings.py`; 5.1.4 and `history_window` now take the token count from the agent library. |
| 4 | applied | `substrate-ui/daemon/sessions/build.py:31-35`; master:81 | Ruling 4 puts the resolver and `cli_versions` in `orchestration/drivers/`. Added `drivers/resolver.py` and `drivers/cli_versions.py`; O-11 imports them; O-13 moves them; 5.2.2 and 5.2.3 rewritten. Line estimates deferred to O-13's read, since `daemon/drivers/` was not read for this plan. |
| 5 | applied; for the master plan | master:95 (ruling 18), master:139 (stage 5 lists O-16), master:144; plan O-8, O-16 | O-16 now names ruling 18's waits and the daemon's stage-6 rewiring. Master section 8 placing O-16 in stage 5 contradicts ruling 18. |
| 6 | applied | `substrate-ui/daemon/sessions/build.py:35` | With finding 4 applied, only the workspace expander remains an argument; O-11 says so until the hosts-and-workspace plan gives it a home. |
| 7 | applied | plan:168; master:17 (principle 2) | The reason argued from today's imports. Replaced with what the module is: the session topology's report Producer and the `RunSpec` that `SessionConfig` carries. Target unchanged. |
| 8 | applied | `ls substrate/src/substrate/topologies/applications/` (`fanout_review.py`, `best_of_n_verified.py`, `research_sweep.py`); master:79 | Ruling 2 sends them to `orchestration/applications/`. Three target rows added, O-12 moves them, 5.1.5 amended, module count now 76. |
| 9 | applied (as a check in O-1) | plan 3.1 header and `forbidden_modules` | INFERRED; import-linter docs not read in this pass. Kept as a verification step in O-1, with the two remedies named, rather than asserted as fact. The kernel-import conflict is moot under master section 7 (public names only). |
| 10 | applied | `substrate/src/substrate/session/registry.py:960-966`; master:154 | Lines 963-964 are docstring; no raise for the ended case appears between 940 and 1012 (`grep raise`: 944, 971, 1006). O-18 now cites the docstring as such, leaves the raise to the card's read, and names the T16 dependency. |
| 11 | applied in part | plan 1.4, 1.8 rows | `inputs/input.py` has no importer and no state: removed; the three Input kinds are the three modules of `inputs/`. `sessions.py` stated as the composition root, whose decision is the wiring. `session_removal.py` now states its ordering as the decision. Smallest-module and `model_step.py` remarks need no change. |
| 12 | rejected | `ls substrate-ui/scripts/check_names.py scripts/check_names.py`: neither exists | INFERRED and not verifiable: the name check does not exist on this branch. Whether "config" passes is for the check's own card. |
| 13 | applied; for the master plan | `substrate/src/substrate/session/topology.py:1939-1941`; master:83 | The code already uses `finalise_on(SessionEnded)` to avoid the trap. O-3 and 5.2.2 now name the count-based recipes on a continued record. Master ruling 6 cites the same lines as where B9 must stop counts finalising the new run; that citation should be corrected there. |

## For the master plan

1. Section 8 lists O-16 in stage 5, while ruling 18 makes O-16 wait on harness cards T2A-3, T2A-10,
   H2b-8, F9, F11 (some stage 10) and the daemon's stage-6 rewiring. Evidence: master:95, 139, 144.
2. Ruling 6 cites `topology.py:1939-1941` as the count trap; those lines show the trap already
   avoided with `finalise_on(SessionEnded)`. Evidence: `substrate/src/substrate/session/topology.py:1939-1941`, master:83.
