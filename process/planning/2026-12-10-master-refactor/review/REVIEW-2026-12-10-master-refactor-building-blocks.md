# REVIEW: building-blocks layer plan, adversarial pass

*2026-12-10. Plan: `PLAN-2026-12-10-master-refactor-building-blocks.md` (BB). Master: `PLAN-2026-12-10-master-refactor.md` (M). Code: `substrate/src/substrate/`.*

## Verdict

Not ready. One card (B4) breaks the kernel contract it exists to enforce, two kernel targets stay over 500 lines after their cards run, the card order writes into files that do not exist yet, and section 6 argues against a master section 6 that has since moved on, while missing one real contradiction (`score`). Most line citations hold: 24 of 27 checked match the code exactly or within two lines.

## Findings

**1. B4 moves `Embedded` out of the kernel, but the kernel's lowering dispatches on it. CONFIRMED.**
Plan: `Embedded` (`kernel/producer.py:64-103`) goes to `composition.py`, "removes the kernel's import of `substrate.composition`" (BB:207, BB:401). Evidence: `kernel/topology.py:164` imports `Embedded as _Embedded`; `kernel/topology.py:355-357` branches on `isinstance(p, _Embedded)` and reads `p.substrate.export_map` and `p.substrate.start()`. After B4 the kernel must import `substrate.composition` at module level, a new upward edge that C10 (BB:366-376) forbids. The decision "how an embedded Producer lowers" is hidden in the kernel today; the plan neither moves it nor puts a shape (protocol) in the kernel that `composition` satisfies. B4 as written cannot pass its own gate.

**2. `kernel/runtime.py` stays over 500 lines. CONFIRMED (arithmetic on the cited ranges).**
Plan: 430 lines (BB:49). The file is 888 physical lines, 903 at 100 columns. The ranges BB moves out are 537-624 (88), 393-449 (57), 632-694 (63), 801-888 (88), 489-535 (47): 343 lines. 888 - 343 = 545 before the new imports the split adds. The estimate is off by about 115 lines; B11's gate C5 fails.

**3. `kernel/bus.py` stays over 500 lines. CONFIRMED (arithmetic).**
Plan: 460 (BB:44). 768 physical lines; BB moves 98-117 (20), 120-174 (55), 234-243 (10), 634-768 (135): 220. Remainder 548. Moving lines 634-768 also takes the file's tail; check whether anything after 768 exists is moot, the file ends at 768.

**4. The card order writes into files that later cards create. CONFIRMED (plan text).**
BB:394 says "Cards run in this order." B9 (BB:409) rewrites `kernel/run_resumption.py`, `kernel/external_event.py` and `record_views/graph.py`, `record_views/narration.py`. `external_event.py` is created by B10 (BB:410), `run_resumption.py` by B11 (BB:414), `record_views/` by B14 (BB:420). All three come after B9. Either B9 rewrites code in `runtime.py`/`record.py` and a later move carries it (then the moves are not pure moves under M §9.2), or the order is wrong. Principle 4 ("fields move before functions", M:19) says the moves go first.

**5. Three target modules write state that another module owns. CONFIRMED (plan text against M principle 3).**
`run_finalisation.py` writes "the Runtime's `_phase`, `_final_payload`, `_kernel_error` through the Runtime" (BB:47); `run_resumption.py` writes "the Bus's `next_seq` and counts; the Runtime's `_run_id`" (BB:48); `external_event.py` writes "the frames it appends at rest" (BB:32) while B11 says "the Runtime stays the one writer of record" (BB:414). M:12 and M:24 require each module to write only its own state. These are cuts by job (the phases of `runtime.py`), not by owned state. Either they are functions of the Runtime that return values the Runtime writes, or the plan names two writers of the record and says why.

**6. `firing.py` "owns" fields that the Bus constructs and the Bus's stats read. CONFIRMED.**
BB:43 gives `firing.py` the six firing fields; they are initialised in the Bus (`kernel/bus.py:234-243`, plus `fired`/`seen` at 242-243) and `quarantined` is read by the writer-stats sample (`bus.py:345`). B5 keeps that read (BB:402). The ownership move is real only if `firing` constructs the fields and exposes a count; the card says the Bus "reads `firing.quarantined`", which leaves the set shared.

**7. `score` placement contradicts M ruling 8 without saying so. CONFIRMED.**
M:85: "`score` reads `Grade` events that only the examples emit, so it goes to the research." BB:180 and B17 (BB:430) send it to `examples/conversation/score.py`. BB section 6 does not list this. On the merits BB's placement is defensible (the grader is a conversation instrument, `conversation.py:127-155` per BB:233), but the conflict must be named.

**8. BB section 6 argues against a stale master. CONFIRMED.**
BB:3 cites "the eight rulings of its section 6"; M section 6 has eighteen (M:78-95). Items 1 (M:85 already deletes `topology`, `demo`, the registry), 4 (M:82 already rules that the research writes `report.json`), 5 (M:83, M:87, M:137 already schedule `previous_run_id` and `until=`), 6 (M:86 and M:137 already list B4), 7 (M:85 already sends `cli/interpreter.py` to substrate-ui) and 8 (M:85 `home.py`) are settled. Under M:76 the plan's first card is supposed to amend its own text; it should drop these and keep only live conflicts (finding 7).

**9. B9 omits the master's preconditions. CONFIRMED (plan text).**
M:137 puts B9 after the pinning gates are rewritten (`session_prompt_once_across_restart.ts:94`, `test_append_at_rest_k340.py:122-131`), and M:83 requires B9 to stop counts restored from the whole record finalising the new run at once. BB's B9 (BB:409) names neither. A B9 that restores counts across runs (`runtime.py:489-500` restores "kind counts + started/ended totals") will finalise the new run immediately under `threshold_count` policies. INFERRED for the failure; CONFIRMED that the restore spans the whole record per that docstring.

**10. Cards need things their stage lacks. CONFIRMED (M:137-140).**
Stage 3 is building blocks. B17 needs daemon and orchestration homes (BB:457), which arrive in stages 5-6. E1 and B18 need orchestration's application homes and `session` registration (BB:456), stage 5. E2's caller `own_interpreter_env()` lives in the daemon (BB:441). Consequence: C1, C2, C10 run "in report mode until B18" (BB:394), so the kernel-closure contract is not enforced until stage 5 or later, while stages 3-4 rewrite the kernel. M:99 says a card that breaks a contract does not close; report mode exempts every stage-3 card.

**11. Names: abbreviations survive and the name check cannot see them. CONFIRMED.**
M:12 requires full words. Targets keep `cli/` (BB:87-89), `cli/stats.py`, `research/assay/stats.py` (BB:118), `examples/ci_configurations.py` and `research/swebench/solver/ci_configuration.py` (BB:117, 264). C5's grep (BB:333) checks only `exec|repro|perf|cfg|util`. Either the plan states these as accepted terms (as the master does for nothing) or renames them.

**12. Shallow modules. CONFIRMED (sizes from BB's own table).**
`kernel/predicate.py` (22 lines, a type alias), `kernel/view.py` (30, a handle after `kind_buffer` leaves), `home.py` (20), `predicates.py` (35, one function). `predicate.py` hides no decision and writes no state; under M:24 it merges into `trigger.py`, its only user. `home.py` does hide one decision (the root path) and is defensible.

**13. `kernel/termination.py` "May import: none" is wrong. CONFIRMED.**
BB:39. `TerminationPolicy` takes `TermContext`, whose `quiescent` and `running` fields (`termination.py:85-86`) are read from Bus counts; the policy module needs at least the `Decision` enum and the context type it already declares, fine, but `run_finalisation.py` and `registration.py` import it. Low impact; the column should be checked by C10 rather than hand-stated.

**14. C1 layer contract is unverified against today's imports and will likely fail. INFERRED.**
BB:290-297 puts `conformance` above `record_views | replay | testing`. `conformance_perf.py:38-43` imports kernel, `termination`, `views` only, consistent. Not checked: whether `replay` imports `record_views` (same layer, forbidden in an import-linter layers contract with `|` independence).

## Claims checked and correct

Eleven files over 500 at 100 columns, values exact (`swebench.py` 1,194; `record.py` 1,056; `runtime.py` 903; `catalog.py` 865; `bus.py` 777; `conformance.py` 702; `record.py` log 633; `chat.py` 513). Upward imports at `kernel/view.py:36`, `kernel/producer.py:89`, `kernel/topology.py:256`. `live.py:109-119` returns on first `RUN_FINALISED`; `tail.py:72` passes `until_finalised=True`. `runtime.py:852-858` refuses a non-paused record; `runtime.py:255` locks only when persistent. `substrate_home` at `constants.py:214`, never called in `kernel/`. Model types at `event.py:427-471` (BB says 419; class starts at 427, M:86 is closer). `Responder` at `protocols.py:50`. Second module with SPDX header at `errors.py:111`, `RateLimitedResponder` at 120. Bus firing fields at 234-243; `quarantined` read at 345. `attach` re-export at `record.py:80`; method binding 1017-1024. `Predicate` re-export at `trigger.py:223`. Bare `substrate` invokes `chat` at `cli/__init__.py:36-37`; verb list 43-64 has no `record`. `quiescence` at `termination.py:76-87`; BB cites its call at `kernel/topology.py:311`, actual 310.

## Not read

The two SYNTHESIS files, the other layer plans, the glossary, `pyproject.toml`, the tests, `../coverage/reading/part-building-blocks-1.txt`, and the code beyond the ranges cited above. Mapping rows for `assay/`, `topologies/`, `language/` were not checked against code. Line totals were computed with a 100-column wrap estimate, not `check_file_size.py`.
