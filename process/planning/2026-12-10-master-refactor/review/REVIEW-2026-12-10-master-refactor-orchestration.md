# REVIEW — orchestration layer plan, adversarial pass

*2026-12-10. Reviews `PLAN-2026-12-10-master-refactor-orchestration.md` against the master plan
and the code on `worktrees/modular-refactor`. These findings are for analysis and verification
before anything is applied (master plan, principle 8). They are not instructions.*

## Verdict

**Not ready to execute.** The defect cards (O-19 to O-27) match the code. The structure has four
faults that block work. The layer contract in check 3.1 contradicts the plan's own import columns.
The vocabulary cycle that O-2 says it ends comes back in the target. The plan contradicts master
rulings 3 and 4 without saying so. And O-11 and O-16 need work from stages 6 and 10, while the
plan puts them in stage 5.

## Findings

**1. The layers contract forbids an import the target requires.** CONFIRMED (plan text).
Claim: `drivers | bundles | records | workspace` form one layer (plan:226). Evidence: in
import-linter, `|` marks independent siblings, which may not import each other. But
`bundles/guidance_level.py` imports `drivers/model_class.py` (plan:72). `lint-imports` fails at
O-13. Wrong: either `drivers` sits below `bundles`, or guidance level belongs in `drivers/`.

**2. O-2 brings back the cycle it claims to end.** CONFIRMED.
Claim: the cycle "ends because `events.py` holds the two payload parts" (plan:257-258). Evidence:
the target has `vocabulary/events.py` importing `vocabulary/kinds.py` (plan:27), and `kinds.py`
importing `vocabulary/events.py` "names only, at the foot" (plan:28). That is the same late-import
pattern as today (`session/__init__.py:12-17`, `vocabulary.py:190`). Wrong: the reverse edge
needs a third module, such as `SESSION_KINDS` built in a module above both, or it must go.

**3. Ruling 3 contradicted, and the contradiction is not stated.** CONFIRMED (plan and master).
Master 6.3 (master:80): token counting, `CLAUDE_FACTOR` included, goes to the agent library.
The plan imports `count_tokens` and `CLAUDE_FACTOR` from `substrate.language` (plan:81, 429).
Today that is `transcript.py:34` (`..language.token_count`). Master 6.3 also sends `catalog.Group`
(`language/catalog.py:20`), `RELATION_LANES` and `drift.WATCHED` (imported today at
`language_view.py:21`) to `orchestration/language/`. The target `language/` has only `lines.py`,
`producer.py` and `view.py` (plan:95-97), so these names have no home in the target. Section 5.2
does not list either point.

**4. Ruling 4 is half-taken.** CONFIRMED (plan and code).
Master 6.4 (master:81) puts the CLI adapter table, version pins, probes and the resolver in
`orchestration/drivers/`. The target `drivers/` has two modules (plan:69-70). Section 5.2.2
(plan:415-418) hands the move to the daemon plan, and O-11 (plan:309) takes the resolver "passed
in" from the daemon. A resolver that orchestration owns is not injected from the layer above.
Today the dependency is `build.py:31-34` (`daemon.drivers.resolver`, `cli_versions`). Wrong: the
target needs `drivers/resolver.py` and `drivers/cli_versions.py`, each with a size estimate, and
O-11 should import them directly. Section 5.2.3 says ruling 4's scope "is wider than its list".
The plan in fact takes a narrower scope.

**5. O-16 cannot land in stage 5.** CONFIRMED (plan and master).
Master ruling 18 (master:95) holds O-16 until the harness cards T2A-3, T2A-10, H2b-8, F9 and F11
are done. Some of those land in stage 10 (master:144). The daemon also imports the seam until its
stage-6 rewiring (O-8 defers to "its cards", plan:293). The grep gives 100 importers on this
branch, which confirms the plan's count (plan:468-470). O-16 (plan:333-336) does not name ruling
18's waits, and master 8 still lists O-16 in stage 5 (master:139). One of the two is wrong, and the
layer plan does not say which.

**6. O-11 needs a daemon interface that does not exist until stage 6.** INFERRED.
O-11 needs "a driver resolver, the MCP flags and config writer, the cache-layout refusal" from the
daemon (plan:415-417). The daemon is stage 6 (master:140). If finding 4 is fixed, this need
largely goes away. The workspace expander (`build.py:35`) is still left to the hosts plan, which is
stage 7 (plan:418-420). Until then `opening/` has no home to import it from.

**7. A mapping row is placed by today's imports.** CONFIRMED (plan:168).
`run.py` goes to `session/run_report.py` "because `topology.py` 1180, 1924 import it". Principle 2
(master:17) rejects that argument. On what the module is (a run session's report Producer, and the
`RunSpec` it reads), the row may still be right. The stated reason has to be replaced.

**8. The application topologies have no target module.** CONFIRMED (code and plan).
`substrate/topologies/applications/` holds `fanout_review.py`, `best_of_n_verified.py` and
`research_sweep.py` beside the five manifests. Master 6.2 (master:79) sends them to
`orchestration/applications/`. The target `applications/` lists `catalog.py`, `builders.py`,
`pair_coding.py` and `application_runs.py` (plan:127-130), and 5.1.5 defers them to "the card that
moves them". There is no target row, no line estimate and no card. The 71-module count leaves them
out.

**9. The forbidden contract will not run as written.** INFERRED (import-linter behaviour not
checked against its docs in this pass).
`forbidden_modules` lists subpackages of an external package (`substrate.kernel`,
`substrate.session` and others, plan:207-212). The `.importlinter` header names only
`root_packages = daemon orchestration` and does not set `include_external_packages`. To my
understanding, import-linter tracks external packages only at the top level, so these entries
either error or check nothing. Forbidding `substrate.kernel` also conflicts with the "building
blocks" imports that `runs/run_sequence.py` and `registry/record_status.py` need (plan:37, 47).
Those imports may pass through the kernel indirectly. The card should verify this against the
import-linter docs.

**10. O-18 omits its master-plan dependency.** CONFIRMED (plan and master).
The master's defect table (master:154) says O-18 lands after T16 rewrites `editor_save.ts`. O-18
(plan:346-349) names only O-3. The plan's cite for the refusal, `registry.py:963-964`, points into
a docstring. The text that says an ended session is refused is at `registry.py:964`. The raise
itself was not located.

**11. Shallow or stateless modules.** CONFIRMED (plan text).
Principle 3 (master:18) merges a module that has neither a hidden decision nor owned state.
- `sessions.py` (plan:131): state "none". Its decision is wiring, which is the composition root's
  job. This is defensible, but it should be said.
- `inputs/input.py` (plan:60): state "none". Its decision is "the three kinds", and no listed
  module imports it except by implication. It looks like a type kept for the noun's sake.
- `session_removal.py` and `inputs/manifest_edit.py` (plan:132, 63): "none of its own". Each
  sequences calls on other owners. They pass only if the ordering is the decision. The table
  states that for `manifest_edit` and not for `session_removal`.

Smallest modules: `names.py` (25 lines), `registry/end_callbacks.py` (40) and
`bundles/guidance_level.py` (50). Each names a decision or a state, so they pass. Every estimate
is under 500, and the largest is `session/model_step.py` at 430 (plan:108). With 70 lines of slack
on a 16-span rewrite, that estimate is the one most at risk.

**12. Names.** INFERRED.
`session/config.py` and `SessionConfig` (plan:103) use "config", an abbreviation of
configuration. Whether `check_names.py` allows it was not checked. `mcp_channel.py` and
`run_table.py` raise no issue.

**13. Section 5.2.2 and the topology note.** CONFIRMED.
The plan says `topology.py:1939-1941` "shows the trap B8/B9 must close" (plan:452-453). The code
already avoids the trap: it uses `finalise_on(SessionEnded)` in place of `threshold_count`
(`topology.py:1939-1941`). The trap B9 must close is in count-based recipes the new run inherits.
The current session topology does not hold it. This is a small point, but O-3's spec should name
the right one.

## Claims verified against the code (CONFIRMED unless noted)

1. `registry.py:1118-1123`: ended to parked, then resume, under the ruling of 2026-09-25. Yes.
2. `registry.py:903-905`: the `set_controls` docstring credits the model step with
   `SessionChanged`. Yes.
3. `registry.py:572-588`: `descendants` walks `composite_of` downward only. Yes (O-15).
4. `applications.py:107-109`: says the cascade runs both ways. Yes.
5. `_write_by_name_index` (`registry.py:688-689, 1562-1563`): no caller outside these two
   definitions, apart from the build copy. Yes (O-20).
6. `turn.py:173-180`: `advance` moves TOOL to MODEL_STEP on completed or failed. Yes.
7. `views.py:310-321`: the subscription has neither kind. Yes (O-19).
8. `topology.py:1502` hard-codes 0.6, while `config.py:66` defaults `driver_headroom_frac`. Yes
   (O-21).
9. `environment.py:60-67` reads only `--model`. Yes.
10. `context_windows.py:96-104` reads `-m` and `--model=` too. Yes (O-22).
11. `workspace.py:107`: `worktree add -B`. Yes (O-24). The `-B` semantics were not checked
    against the git docs.
12. `run.py:55-58` has no `check`, and `review.py:48-51` uses `check=True`. Yes (O-25).
13. `mcp_channel.py:145-146, 159`: the lock is released before `run_coroutine_threadsafe`. Yes
    (O-26). Whether that actually races is still plausible, not shown.
14. `ci.py:94-97`: `turns[-1]` on empty input. Yes (O-27).
15. `topology.py:739-742` and `1382-1385`: duplicate `_answers_reply`, the module one reading
    `.payload`. Yes.
16. `topology.py:51` `_tool_factory`, and `823` `_named_to_positional`. Yes.
17. `substrate_boundary.py:112-113` exports `_record_state` and `_scan_record_status`. Yes.
18. `session/__init__.py:12-17`: import-order priming for the cycle. Yes.
19. `hold.py:88, 112`: run map keyed by owner. Yes.
20. `delegate.py:171`: `composite_of=parent.session_id`. Yes.
21. `topology.py:1140`: the comment says "32 locals" where the plan says 35 (plan:178, 304).
    Partly confirmed: the count is unresolved.
22. `topology.py` has 2,030 lines where the plan says 2,031, and the mapping cites up to 2028.
    Off by one, not material.
23. 100 importers of `substrate_boundary`. Yes.
24. Module count 71 and 16 folders. The arithmetic checks.

## Not read

The full bodies of `registry.py`, `topology.py`, `delegate.py`, `transcript.py`,
`session_prompt_producer.py` and `hold.py`. Only cited spans were read, so the line ranges in the
split mappings (plan:166, 178-179) are not verified span by span. Also not read: the other layer
plans (agent library, daemon, hosts), the two SYNTHESIS files, `check_names.py`, the import-linter
documentation, and `daemon/drivers/`.
