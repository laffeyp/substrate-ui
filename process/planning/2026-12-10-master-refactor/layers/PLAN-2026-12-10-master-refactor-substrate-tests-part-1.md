# PLAN — the master refactor: substrate's tests, part 1 of 2

*2026-12-10. Layer plan under `PLAN-2026-12-10-master-refactor.md`, whose section 6 rulings bind it. Scope: the 170 paths in `../coverage/reading/part-substrate-tests-1.txt` (the `_characterization_361.py` and `_typed_topology_negatives_365.py` modules, `assay/`, `cli/`, `conformance/`, `conftest.py`, `kernel/`, `language/`, `models/`, `record/`, and `session/` from `test_active_runtimes.py` through `test_parked_session_resumes_under_converted_session.py`), 25,881 lines. Part 2 maps the rest of `../coverage/scope-substrate-tests.txt` (the rest of `session/`, `support/`, `topologies/`, the boundary contract). The draft `PLAN-2026-12-10-master-refactor-substrate-tests.md` was checked against the code and is not a source. Where this part departs from it, the row gives the line evidence.*

**Read in full: 170 of 170 files.** Each file was read whole with `Read`, `test_assay_report.py` (701 lines) and `test_robustness.py` (608) with `allow_large`. No file was read by signature or excerpt.

## 0. The rule

A test sits with the code it tests, by what that code is. Seven homes follow from the master plan's layers and rulings 1–5 and 8:

| Home | Holds tests of | Ruling |
|---|---|---|
| `substrate/tests/kernel/` | the kernel: Runtime, Bus, Producer, Trigger, Route, termination, budget, cancel, resume, append at rest, errors, lifecycle Structs | §3 layer 1 |
| `substrate/tests/library/` | the library over the kernel: joins, composition | §3 layer 1; the building-blocks plan's gate E3 names `tests/library` |
| `substrate/tests/record/` | the record, its frames, encoding, blob store, read model, Views over it (graph, narrate, inspect, comparator), replay | §3 layer 1 |
| `substrate/tests/conformance/`, `substrate/tests/command_line/` | conformance; the verbs substrate keeps (`run`, `replay`, `resume`, `tail`, `inspect`, `validate`, `conformance`, `stats`, `install`, `python -m substrate`) | ruling 8 |
| `substrate/tests/language/` | text measures: tokenizer, measures, lexicons, drift, windows, catalog, profile | ruling 3 |
| `substrate/tests/agents/` | model adapters, stream parsers, the respond seam, patterns (`best_of_n`, `code_review`, `coding_flow` with its gate and task) | rulings 1, 4 |
| `substrate/research/tests/` | the assay and SWE-bench research | §3 "Beside" |
| `substrate/examples/tests/` | the demo topologies' observations and committed records (not the patterns of ruling 1, not `daily`, an application under ruling 2) | rulings 1, 2 |
| `substrate-ui/tests/orchestration/` | sessions as Runs, the registry, delegation, prompts, bundles, skills, runs, the MCP channel, applications, drivers, the language view, the program's verbs | rulings 2, 4, 8 |

`cli` is not a full word, so substrate's CLI tests go to `command_line/`, matching the agent-library plan's `agents/command_line/`. Every file drops its sprint suffix (`_361`, `_k340`, `_232b`): the number names when, not what. A test in a lower home imports nothing from a higher home and no test module.

## 1. The target

A test file writes no state but its `tmp_path`; the "writes" column names state beyond that. Line estimates are at 100 columns after the cards below, summed from the source line ranges each target takes.

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `substrate/tests/conftest.py` | the building blocks' test session | the live event log printed for real-model tests (`conftest.py:111-188`) | nothing outside `tmp_path` | `substrate.kernel.log.live` | 85 |
| `substrate/src/substrate/testing.py`, frame pin part (owned by the building-blocks plan) | test assertions | how a frame list is scrubbed of named noise and compared with a committed fixture (`_characterization_361.py:48-110`) | the fixture file, only under the regenerate flag | `substrate.record` | +75 |
| `substrate/tests/support/pause_resume.py` | a paused topology | the pause-then-approve topology two kernel tests share (`test_resume.py:36-106`) | none | building blocks | 80 |
| `substrate/tests/support/typed_ensemble.py` | a typed ensemble topology | the five-member typed topology the typing tests use, replacing `topologies.r1_ensemble_declared` | none | building blocks | 90 |
| `substrate/tests/kernel/` (27 files) | the kernel | each kernel contract | `tmp_path` records | building blocks, `tests.support` | 4,700 |
| `substrate/tests/kernel/robustness_topologies.py` | the robustness topologies | the structs and topologies the three robustness files share (`test_robustness.py:31-40, 76-93, 108-128, 242-252`); it sits in `kernel/`, not `support/`, because only the three kernel robustness files read it, while `support/` holds data that tests in more than one home read | none | building blocks | 90 |
| `substrate/tests/kernel/typed_topology_negatives.py` | typed wiring mistakes | the four mistakes `mypy --strict` must reject; not collected | none | building blocks, `tests.support.typed_ensemble` | 60 |
| `substrate/tests/library/` (3 files) | joins, composition | `Join.ready` and `group`; embedding and export maps | `tmp_path` | building blocks | 560 |
| `substrate/tests/record/` (19 files) | the record and its Views | framing, encoding, blobs, read range, read model, graph, narrate, inspect, comparator, replay, sidecar, manifest | `tmp_path`; fixture records it writes itself | building blocks | 2,700 |
| `substrate/tests/record/support.py` | fixture records | the small topologies the record tests write their own records with, replacing `code_review`, `natural_conversation`, `pair_coding_chunked` and `session` records | `tmp_path` | building blocks | 150 |
| `substrate/tests/conformance/` (2 files) | conformance | the 17 checks and the perf probe | none | building blocks | 160 |
| `substrate/tests/command_line/` (4 files) | substrate's verbs | exit codes and output of the verbs ruling 8 leaves in substrate | `tmp_path`, `HOME` under `tmp_path` | building blocks, `substrate.cli` | 620 |
| `substrate/tests/language/` (8 files) | text measures | tokenizer, measures, lexicons, drift, windows, catalog, profile digest, token count | none | `substrate.language` | 760 |
| `substrate/tests/agents/models/` (17 files) | model adapters and stream parsers | each adapter's request, response, usage, streaming and cancel | `tmp_path` | building blocks, `substrate.agents` | 1,700 |
| `substrate/tests/agents/patterns/test_best_of_n_join.py` | the best-of-n pattern | its judge fires once per round through `Join` (`test_joins_449.py:78-107`) | `tmp_path` | building blocks, `substrate.agents` | 45 |
| `substrate/tests/agents/patterns/test_code_review_join.py` | the code-review pattern | its fan-in join (`test_join_rest_of_fanin_450.py:59-67`) | `tmp_path` | building blocks, `substrate.agents` | 20 |
| `substrate/research/tests/conftest.py` | the research test session | the opt-in Docker tier (`conftest.py:191-207`) | none | pytest | 25 |
| `substrate/research/tests/assay/` (32 files) | the assay | cells, oracle, stats, report, preregistration, SWE-bench binding, containers, salvage | `tmp_path` | building blocks, `substrate.agents`, `examples`, `research` | 5,300 |
| `substrate/research/tests/assay/case_results.py` | assay result rows | the `CaseResult` builders the report tests share (`test_assay_report.py:26-44, 528-570`) | none | `research` | 70 |
| `substrate/research/tests/assay/coding_references.toml` | reference solutions | the 58 reference answers `test_coding_problems.py:18-173` holds as over-wide literals | none | data | 450 |
| `substrate/examples/tests/` (from this part: 5 files) | examples' observations | each example's join, its committed record, its declared form | `tmp_path` | building blocks, `substrate.agents`, `examples` | 330 |
| `substrate-ui/tests/orchestration/conftest.py` | orchestration's test session | the fresh `SUBSTRATE_HOME` per run and `no_escape_guard` over the real `~/.substrate` (`conftest.py:32-108`) | the temporary `SUBSTRATE_HOME` | `orchestration`, `substrate` public names | 85 |
| `substrate-ui/tests/orchestration/support/session_turns.py` | a scripted session turn | the capture driver and one-turn runner nine session tests repeat (`test_changes_reach_next_prompt_300.py:36-87`) | `tmp_path` | `orchestration`, `substrate.testing`, `substrate.agents.testing` | 70 |
| `substrate-ui/tests/orchestration/sessions/` (from this part: 17 files) | a session as a Run | turns, interrupts, streaming frames, thinking, attachments, handoff | `tmp_path` | as support | 1,900 |
| `…/registry/` (4 files) | the session registry | running handles, pending interrupts, append between turns | `tmp_path` | as support | 520 |
| `…/delegation/` (6 files) | delegation and parent links | child sessions, schema, standing sessions, context slice | `tmp_path` | as support | 1,150 |
| `…/prompts/` (18 files) | prompts | fragments, history, compaction, controls, memory, guidance, token scale | `tmp_path` | as support | 2,350 |
| `…/bundles/` (6 files) | bundles | loading, extends, listing, templates, wizard texts | `tmp_path` | as support | 560 |
| `…/skills/` (1), `…/runs/` (3), `…/mcp_channel/` (1), `…/applications/` (2), `…/drivers/` (2) | skills; runs; the MCP channel; application manifests and joins; model classes and context windows (ruling 4) | as named | `tmp_path` | as support | 1,180 |
| `…/language_view/` (6 files) | the language view | lines, producer, View, vocabulary, catalog intents | `tmp_path` | as support | 720 |
| `…/command_line/` (8 files) | the program's verbs | `chat`, its loop, signals, slash commands, `session`, `bundle`, `language`, `handoff` | `tmp_path` | as support, `server.py` | 1,000 |

Module count: 31 target modules and packages in this table, each orchestration subpackage counted once. Every target file is under 500 lines; the two over it today (`test_assay_report.py` 701, `test_robustness.py` 608) split in card R6. `test_coding_problems.py` holds 65 lines over 100 columns that a formatter cannot wrap (string literals at `:108-172`); card R7 moves them to data.

## 2. The mapping

One row per path in the part, path exactly as listed. "Move" is a pure move with the rename; "move, path anchor" adds the one-line fix card R8 names; "split" and "rewrite" name their card.

| Path | Goes to | Move / rewrite / delete, and why |
|---|---|---|
| `substrate/tests/_characterization_361.py` | `substrate/src/substrate/testing.py`: `normalize` (`:48-68`), the pin (`:71-110`) as `pin_frames(fresh, fixture: Path, *, order_invariant)` | rewrite (card P3): a frame pin is a test assertion of the building blocks; orchestration's seven pinning tests in substrate-ui cannot import substrate's `tests` package. `FIXTURE_DIR` (`:44`) becomes the caller's argument, because `test_kernel_failure_frames_367.py:164` and six other callers each own their fixtures. The `wall_ms` and workspace-path scrubs (`:48-60`) become parameters: `wall_ms` is the agent library's usage field, the workspace an orchestration noun |
| `substrate/tests/_typed_topology_negatives_365.py` | `substrate/tests/kernel/typed_topology_negatives.py` | rewrite (card R2): imports `Adjudicate, Candidate, Verdict` from the example `topologies.r1_ensemble_declared` (`:24`); takes them from `tests/support/typed_ensemble.py` |
| `substrate/tests/assay/test_assay_cells.py` | `substrate/research/tests/assay/test_assay_cells.py` | move: the assay is research |
| `substrate/tests/assay/test_assay_coding.py` | `substrate/research/tests/assay/test_assay_coding.py` | move: the assay is research; imports `coding_flow.gate` (`:14-18`), a pattern under ruling 1 (`substrate.agents.patterns.coding_flow`), which research may use |
| `substrate/tests/assay/test_assay_control_plane.py` | `substrate/research/tests/assay/test_assay_control_plane.py` | move: the assay is research |
| `substrate/tests/assay/test_assay_grader_error_and_qualifiers.py` | `substrate/research/tests/assay/test_assay_grader_error_and_qualifiers.py` | move: the assay is research |
| `substrate/tests/assay/test_assay_oracle.py` | `substrate/research/tests/assay/test_assay_oracle.py` | move: the assay is research; runs the agent library's `tool_loop_topology` (`:23`) |
| `substrate/tests/assay/test_assay_preregistration.py` | `substrate/research/tests/assay/test_assay_preregistration.py` | move: the assay is research |
| `substrate/tests/assay/test_assay_realmodel.py` | `substrate/research/tests/assay/test_assay_real_model.py` | move: the assay is research; `realmodel` is not a word |
| `substrate/tests/assay/test_assay_report.py` | `research/tests/assay/test_assay_report_reproduction.py` (`:47-243`, `:445-448`); `…/test_assay_report_arm_fields.py` (`:246-522`); `…/test_assay_report_unpublishable.py` (`:525-701`); `_cr` and `_cr_verdict`, `_floor_suite` to `case_results.py` | split (card R6): 701 lines; three report sections, each under 300 |
| `substrate/tests/assay/test_assay_stats.py` | `substrate/research/tests/assay/test_assay_stats.py` | move: the assay is research |
| `substrate/tests/assay/test_assay_swebench.py` | `substrate/research/tests/assay/test_assay_swebench.py` | move: SWE-bench is research |
| `substrate/tests/assay/test_assay_swebench_agent.py` | `substrate/research/tests/assay/test_assay_swebench_agent.py` | move: SWE-bench is research |
| `substrate/tests/assay/test_assay_swebench_harness_binding.py` | `substrate/research/tests/assay/test_assay_swebench_harness_binding.py` | move: SWE-bench is research; its Docker tier gate moves with it to the research conftest |
| `substrate/tests/assay/test_assay_swebench_host.py` | `substrate/research/tests/assay/test_assay_swebench_host.py` | move: SWE-bench is research |
| `substrate/tests/assay/test_assay_swebench_matrix.py` | `substrate/research/tests/assay/test_assay_swebench_matrix.py` | move: SWE-bench is research |
| `substrate/tests/assay/test_assay_swebench_suite.py` | `substrate/research/tests/assay/test_assay_swebench_suite.py` | move: SWE-bench is research |
| `substrate/tests/assay/test_assay_swebench_workspace.py` | `substrate/research/tests/assay/test_assay_swebench_workspace.py` | move: SWE-bench is research |
| `substrate/tests/assay/test_coding_problems.py` | `substrate/research/tests/assay/test_coding_problems.py`; `_REFERENCES` (`:18-173`) to `coding_references.toml` | rewrite (card R7): 65 lines over 100 columns are string literals no formatter wraps |
| `substrate/tests/assay/test_confirmatory_runner_exception_scope.py` | `substrate/research/tests/assay/test_confirmatory_runner_exception_scope.py` | move, path anchor (card R8): reads `src/substrate/assay/run.py` and `scripts/` by `__file__` depth (`:48-50`, `:70-72`) |
| `substrate/tests/assay/test_container_events.py` | `substrate/research/tests/assay/test_container_events.py` | move; defect X1: `:118-119` reads `sys.modules[...]`, set only if an earlier test in the file imported the module |
| `substrate/tests/assay/test_container_solve_and_grade_arm.py` | `substrate/research/tests/assay/test_container_solve_and_grade_arm.py` | move: SWE-bench is research |
| `substrate/tests/assay/test_container_solve_and_grade_arm_e2e.py` | `substrate/research/tests/assay/test_container_solve_and_grade_arm_end_to_end.py` | move: SWE-bench is research; `e2e` is not a word |
| `substrate/tests/assay/test_grade_producer.py` | `substrate/research/tests/assay/test_grade_producer.py` | move: SWE-bench is research |
| `substrate/tests/assay/test_harness_events.py` | `substrate/research/tests/assay/test_harness_events.py` | move; defect X1: `:74` reads `sys.modules["substrate.assay.swebench"]`, a `KeyError` when the test runs alone |
| `substrate/tests/assay/test_image_pull_events.py` | `substrate/research/tests/assay/test_image_pull_events.py` | move, path anchor (card R8): `_RUNNER` by `__file__` depth (`:22-24`) |
| `substrate/tests/assay/test_log_projection_oracle_producer_failed.py` | `substrate/research/tests/assay/test_log_projection_oracle_producer_failed.py` | move: SWE-bench is research |
| `substrate/tests/assay/test_per_cell_timeout.py` | `substrate/research/tests/assay/test_per_cell_timeout.py` | move, path anchor (card R8): `:59-61` |
| `substrate/tests/assay/test_repo_clone_events.py` | `substrate/research/tests/assay/test_repository_clone_events.py` | move: SWE-bench is research; `repo` is not a word |
| `substrate/tests/assay/test_run_suite_with_salvage.py` | `substrate/research/tests/assay/test_run_suite_with_salvage.py` | move: the assay is research |
| `substrate/tests/assay/test_solve_and_grade_arm_and_suite.py` | `substrate/research/tests/assay/test_solve_and_grade_arm_and_suite.py` | move: SWE-bench is research |
| `substrate/tests/assay/test_solve_and_grade_topology.py` | `substrate/research/tests/assay/test_solve_and_grade_topology.py` | move: SWE-bench is research |
| `substrate/tests/cli/test_all_wizard_templates_232b.py` | `substrate-ui/tests/orchestration/bundles/test_wizard_templates.py` | move (card M6): the templates are bundles (`:17`, `substrate.session.templates`) and `bundle create` is the program's verb (ruling 8); the patch target `substrate.cli.bundle._bundles_root_cli` (`:96`) follows the verb |
| `substrate/tests/cli/test_cli.py` | `substrate/tests/command_line/test_command_line.py` (`:1-136`, `:167-440`); `substrate/tests/kernel/test_error_hierarchy.py` (`:137-164`) | split (card R5): `test_public_exception_hierarchy_is_rooted_at_substrate_error` tests the kernel's errors, not a verb. Defect X2: the docstring (`:5-9`) claims an F-API-6 import check that no test in the file makes |
| `substrate/tests/cli/test_cli_bundle_subverbs_222.py` | `substrate-ui/tests/orchestration/command_line/test_bundle_verbs.py` | move (card M6): `bundle` is the program's verb (ruling 8) |
| `substrate/tests/cli/test_cli_chat_218.py` | `substrate-ui/tests/orchestration/command_line/test_chat.py` | move (card M6): `chat` and `daemon` are the program's verbs |
| `substrate/tests/cli/test_cli_failure_surfacing.py` | `substrate/tests/command_line/test_failure_surfacing.py` | rewrite (card R4): three tests run the example `code_review` by name (`:66-67`, `:98`, `:120`); they register a clean topology of their own. The frame pin moves to `pin_frames` (P3) |
| `substrate/tests/cli/test_cli_repl_219.py` | `substrate-ui/tests/orchestration/command_line/test_chat_loop.py` | move (card M6): the chat loop; `ui_daemon` (`:21`) becomes substrate-ui's own server |
| `substrate/tests/cli/test_cli_session_subverbs_222.py` | `substrate-ui/tests/orchestration/command_line/test_session_verbs.py` | move (card M6): `session` is the program's verb |
| `substrate/tests/cli/test_cli_signals_220.py` | `substrate-ui/tests/orchestration/command_line/test_chat_signals.py` | move (card M6); defect X2: the docstring (`:5-16`) says the SIGINT and SIGHUP handlers are tested; `test_ctrl_c_idle_does_not_end_session` (`:87-103`) calls `_daemon.interrupt` only, and no test sends SIGHUP |
| `substrate/tests/cli/test_cli_slash_221.py` | `substrate-ui/tests/orchestration/command_line/test_chat_slash_commands.py` | move (card M6): chat slash commands |
| `substrate/tests/cli/test_mad_lib_wizard_232.py` | `…/bundles/test_template_interpolation.py` (`:26-74`); `…/command_line/test_bundle_wizard.py` (`:77-129`) | split (card R5): the interpolator is a bundle template; the wizard is the `bundle create --wizard` verb |
| `substrate/tests/cli/test_main_module.py` | `substrate/tests/command_line/test_main_module.py` | rewrite (card R4): `:17` runs `demo replay code_review`, an example; it replays a record the test writes. `install` stays (ruling 8) |
| `substrate/tests/cli/test_score_command.py` | `substrate/research/tests/test_score_command.py` | move (card M4): ruling 8 sends `score` to the research, since it reads `Grade` events that only the example instruments emit (`:20-22`, `natural_conversation_topology(instruments=True)`) |
| `substrate/tests/conformance/test_conformance.py` | `substrate/tests/conformance/test_conformance.py` | move: conformance is a building block |
| `substrate/tests/conformance/test_perf.py` | `substrate/tests/conformance/test_performance.py` | move: conformance; `perf` is not a word |
| `substrate/tests/conftest.py` | `substrate/tests/conftest.py` (`:111-188`); `substrate-ui/tests/orchestration/conftest.py` (`:32-108`); `substrate/research/tests/conftest.py` (`:191-207`) | split (card P2): three decisions in one file. The state root and escape guard serve session and real-model tool tests; the Docker tier gate serves SWE-bench tests only. The draft missed the third |
| `substrate/tests/kernel/test_append_at_rest_k340.py` | `substrate/tests/kernel/test_append_at_rest.py` (`:1-170`); `substrate-ui/tests/orchestration/registry/test_append_event.py` (`:173-287`) | split (card R1): the first half drives `append_at_rest` on the kernel's own topology; the second drives `SessionRegistry.append_event`. The kernel half takes `pause_resume_topology` and `Stage1Done` from `tests/support/pause_resume.py`, not from `tests.kernel.test_resume` (`:39`, `:135`, `:141`, `:153`, `:159`). Defect X5: `:122-131` pins that a finalised record refuses an append, which ruling 6 reverses |
| `substrate/tests/kernel/test_attach.py` | `substrate/tests/kernel/test_attach.py` | move: the live follower is the kernel's |
| `substrate/tests/kernel/test_cancel_before_start_354.py` | `substrate/tests/kernel/test_cancel_before_start.py` (`:1-93`); `…/orchestration/sessions/test_interrupt_during_bootstrap.py` (`:96-160`) | split (card R1): two kernel tests on `_tick_topo`, one session-registry test. Not a rewrite: the kernel half already builds its own topology |
| `substrate/tests/kernel/test_cancel_others.py` | `substrate/tests/kernel/test_cancel_others.py` | move: a termination policy path |
| `substrate/tests/kernel/test_cancel_producer.py` | `substrate/tests/kernel/test_cancel_producer.py` | move: `Runtime.cancel_producer` |
| `substrate/tests/kernel/test_composition.py` | `substrate/tests/library/test_composition.py` | move: `substrate.composition` is the library over the kernel (`:13`) |
| `substrate/tests/kernel/test_declaration_state_shared_388.py` | `substrate/tests/kernel/test_declaration_state_shared.py` | move: `Producer(state=)` registration |
| `substrate/tests/kernel/test_errors_name_the_value_297.py` | `substrate/tests/kernel/test_errors_name_the_value.py` (`:1-83`, `:105-113`, kernel part of `:116-132`); `substrate/tests/agents/models/test_command_line_responder_errors.py` (`:86-102`) | split (card R5): two tests construct `CliResponder` (`:25`), an adapter. The source scan (`:116-132`) reads files of three layers by `parents[2]`; each layer's files are scanned by that layer's test (kernel here; `session/*` and `topologies/coding_flow` by orchestration and examples) |
| `substrate/tests/kernel/test_inject_event.py` | `substrate/tests/kernel/test_inject_event.py` | move: `Runtime.inject_event`, the kernel's entry for an `ExternalEvent` |
| `substrate/tests/kernel/test_input_check_267.py` | `substrate/tests/kernel/test_input_check.py` | move: kernel input validation |
| `substrate/tests/kernel/test_input_isolation_267.py` | `substrate/tests/kernel/test_input_isolation.py` | move: kernel input copies |
| `substrate/tests/kernel/test_join_rest_of_fanin_450.py` | `substrate/tests/library/test_joins.py` (`:35-46`); `…/orchestration/applications/test_research_sweep_join.py` (`:49-56`); `substrate/tests/agents/patterns/test_code_review_join.py` (`:59-67`); `substrate/examples/tests/code_evolution/test_code_evolution_join.py` (`:70-93`) | split (card R2): one unit and three observations on three owners. `research_sweep` is an application (ruling 2); `code_review` is a pattern (ruling 1); `code_evolution` is an example. `:24` imports another test module (`test_code_evolution_declared_383`) |
| `substrate/tests/kernel/test_joins_449.py` | `substrate/tests/library/test_joins.py` (`:22-75`); `substrate/tests/agents/patterns/test_best_of_n_join.py` (`:78-107`) | split (card R2): `best_of_n` is a pattern (ruling 1), not an example as the draft placed it. `:19` imports another test module |
| `substrate/tests/kernel/test_kernel_budget.py` | `substrate/tests/kernel/test_budget.py` | move: `Budget` registration |
| `substrate/tests/kernel/test_kernel_budget_wall_seconds.py` | `substrate/tests/kernel/test_budget_wall_seconds.py` | move: `Budget.wall_seconds` enforcement |
| `substrate/tests/kernel/test_kernel_failure_frames_367.py` | `substrate/tests/kernel/test_failure_frames.py` | move, then P3's call shape: `:38` imports `FIXTURE_DIR` and `:164` reads it directly |
| `substrate/tests/kernel/test_lifecycle_structs_366.py` | `substrate/tests/kernel/test_lifecycle_structs.py` | move: the twelve lifecycle Structs |
| `substrate/tests/kernel/test_liveness.py` | `substrate/tests/kernel/test_liveness.py` | move: self-feeding triggers terminate |
| `substrate/tests/kernel/test_locking.py` | `substrate/tests/kernel/test_locking.py` | move: the record lock |
| `substrate/tests/kernel/test_on_failure_455.py` | `substrate/tests/kernel/test_on_failure.py` | move: `on_failure` is in `kernel.errors` (`:14`) |
| `substrate/tests/kernel/test_producer_runs_from_declaration.py` | `substrate/tests/kernel/test_producer_runs_from_declaration.py` (`:1-38`, `:63-104`); `substrate/tests/agents/models/test_responder_protocol.py` (`:41-60`) | split (card R5): `test_responder_is_on_api_and_is_structural` tests `Responder` and the model types, which leave the kernel with agent-library card A1 |
| `substrate/tests/kernel/test_producer_timeout_error.py` | `substrate/tests/kernel/test_producer_timeout_error.py` | move; defect X4: no SPDX header (`:1`) |
| `substrate/tests/kernel/test_resume.py` | `substrate/tests/kernel/test_resume.py` (`:1-35`, `:109-288`); `substrate/tests/support/pause_resume.py` (`:36-106`) | split (card P4): the topology is data two kernel files share; it leaves the test module so no test imports a test |
| `substrate/tests/kernel/test_robustness.py` | `…/kernel/test_robustness_ingestion.py` (`:41-181`); `…/kernel/test_robustness_storage_and_cooldown.py` (`:183-411`); `…/kernel/test_robustness_failures.py` (`:414-609`); shared structs to `robustness_topologies.py` | split (card R6): 608 lines; three fault families |
| `substrate/tests/kernel/test_routes.py` | `substrate/tests/kernel/test_routes.py` | move: Routes and staging |
| `substrate/tests/kernel/test_runtime.py` | `substrate/tests/kernel/test_runtime.py` | move: the event-sequence oracle |
| `substrate/tests/kernel/test_runtime_liveness_251.py` | `substrate/tests/kernel/test_runtime_liveness.py` | move: kernel liveness rules |
| `substrate/tests/kernel/test_subscription_index_370.py` | `substrate/tests/kernel/test_subscription_index.py` | move: imports `_SubscriptionIndex` (`:18`), a private name the kernel's own tests may read |
| `substrate/tests/kernel/test_to_registration_464.py` | `substrate/tests/kernel/test_to_registration.py` (`:1-22`, `:33-64`); `substrate/examples/tests/test_examples_are_declarations.py` (`:25-30`) | split (card R2): `test_bundled_set_is_the_eighteen` counts `topologies.BUNDLED`; after ruling 2 the examples hold fewer than 18, and the count is theirs |
| `substrate/tests/kernel/test_typed_topology_365.py` | `substrate/tests/kernel/test_typed_topology.py` | rewrite (card R2): runs the example `r1_ensemble_declared` (`:38-44`); runs `tests/support/typed_ensemble.py`. `_NEGATIVES` (`:46`) points at the new negatives path |
| `substrate/tests/kernel/test_types.py` | `substrate/tests/kernel/test_event_types.py` | move: `Event`, `ProducerRef`, `BlobRef`, `Subscription`; the docstring's `types.py` (`:3`) no longer exists |
| `substrate/tests/kernel/test_vocabulary_parity_394.py` | `substrate/tests/kernel/test_vocabulary_parity.py` | move: the folder depth is unchanged, so `parents[2]` (`:34`) still reaches `process/signals` |
| `substrate/tests/language/test_guidance_generic_287.py` | `substrate-ui/tests/orchestration/prompts/test_guidance_texts_are_generic.py` | move, path anchor (card M6): it reads the shipped bundles, skills and role prompts under `src/substrate/session` (`:18-25`), orchestration's texts. Not text-measure research, as the draft had it |
| `substrate/tests/language/test_language_catalog_312.py` | `substrate/tests/language/test_catalog.py` (`:52-63`, `:74-75`); `…/orchestration/language_view/test_language_intents.py` (`:43-49`, `:66-71`) | split (card R5): two tests import `session.language_lines` and `session.vocabulary` (`:13-18`, `:45`); the rest read only `substrate.language` |
| `substrate/tests/language/test_language_drift_305.py` | `substrate/tests/language/test_drift.py` | move: the Page-Hinkley detector is a text measure (ruling 3), not research as the draft had it |
| `substrate/tests/language/test_language_lines_308.py` | `…/orchestration/language_view/test_language_lines.py` (`:1-180`); `substrate/tests/language/test_measures.py` (`:183-190`) | split (card R5): `language_lines` over a session record and the `language` verb (ruling 8) are orchestration; the 1,200-reply profile run is a text measure |
| `substrate/tests/language/test_language_measures_304.py` | `substrate/tests/language/test_measures.py` | move: text measures (ruling 3); `ROOT = parents[2]` (`:31`) keeps its depth |
| `substrate/tests/language/test_language_producer_310.py` | `substrate-ui/tests/orchestration/language_view/test_language_producer.py` | move (card M6): the session's `language` producer; pin through P3 |
| `substrate/tests/language/test_language_view_313.py` | `substrate-ui/tests/orchestration/language_view/test_language_view.py` | move (card M6): the language View over a session record |
| `substrate/tests/language/test_language_vocabulary_309.py` | `…/orchestration/language_view/test_language_vocabulary.py` (`:15-72`, `:87-97`); `substrate/tests/language/test_profile_instrument.py` (`:75-84`) | split (card R5): the session vocabulary and events are orchestration; the digest and watched set are the profile's. `:92-95` reads the `daily` record by path, an application's record under ruling 2; it reads a record the test writes (card R3) |
| `substrate/tests/language/test_language_windows_306.py` | `substrate/tests/language/test_windows.py` | move: text measures (ruling 3) |
| `substrate/tests/language/test_lexicons_303.py` | `substrate/tests/language/test_lexicons.py` | move: text measures (ruling 3) |
| `substrate/tests/models/test_adapters_ensemble.py` | `substrate/tests/agents/models/test_ensemble.py` | move: a model adapter |
| `substrate/tests/models/test_capability_protocols_400.py` | `substrate/tests/agents/models/test_capability_protocols.py` | move: adapter capability Protocols |
| `substrate/tests/models/test_cli_prompt_on_stdin.py` | `substrate/tests/agents/models/test_command_line_prompt_on_standard_input.py` | move: `CliResponder` |
| `substrate/tests/models/test_cli_responder_cancel_102.py` | `substrate/tests/agents/models/test_command_line_responder_cancel.py` | move; defect X4: no SPDX header |
| `substrate/tests/models/test_cli_responder_cwd_114.py` | `substrate/tests/agents/models/test_command_line_responder_working_folder.py` | move: `CliResponder` |
| `substrate/tests/models/test_harness_reasoning_stream.py` | `substrate/tests/agents/models/test_stream_parsers_reasoning.py` (`:1-112`); `…/orchestration/sessions/test_harness_reasoning_frames.py` (`:115-205`) | split (card R5): four parser tests read `harness_streams` alone, which goes to `agents/command_line/stream_parsers.py` (agent-library plan row for `harness_streams.py`); two run a session. The draft sent the whole file to orchestration |
| `substrate/tests/models/test_harness_stream_283.py` | `substrate/tests/agents/models/test_stream_parsers.py` (`:1-136`, `:169-219`); `…/orchestration/sessions/test_harness_calls_recorded.py` (`:139-166`) | split (card R5): parser, `respond` and live tests are the adapter's; one session test is orchestration. The session half needs `cursor.jsonl` from `tests/fixtures/harness_streams` (`:38`), so the fixture is copied into substrate-ui's fixtures |
| `substrate/tests/models/test_metadata_probes_402.py` | `substrate/tests/agents/models/test_metadata_probes.py` | move: adapter Protocols |
| `substrate/tests/models/test_metering.py` | `substrate/tests/agents/models/test_metering.py` | move: adapter usage |
| `substrate/tests/models/test_model_request_395.py` | `substrate/tests/agents/models/test_model_request.py` | move: the respond seam; `:28` needs `frozen_model_calls` from part 2's support row |
| `substrate/tests/models/test_ollama_astream.py` | `substrate/tests/agents/models/test_ollama_stream.py` | move: an adapter; `astream` is not a word |
| `substrate/tests/models/test_ollama_astream_tools.py` | `substrate/tests/agents/models/test_ollama_stream_tools.py` | move: an adapter |
| `substrate/tests/models/test_ollama_reasoning_effort.py` | `substrate/tests/agents/models/test_ollama_reasoning_effort.py` | move: an adapter |
| `substrate/tests/models/test_rate_limit.py` | `substrate/tests/agents/models/test_rate_limit.py` | move: an adapter wrapper |
| `substrate/tests/models/test_realmodel_ollama_num_ctx_truncation.py` | `substrate/tests/agents/models/test_ollama_context_truncation_real_model.py` | move: it probes Ollama and imports no substrate module; it guards the adapter's `num_ctx`. Its docstring cites `server.py` (`:8`, `:109`); the comment is restated without it |
| `substrate/tests/models/test_respond_to_adapters_396.py` | `substrate/tests/agents/models/test_respond_seam.py` | move: the respond seam; `:29` needs `frozen_model_calls` |
| `substrate/tests/record/test_blob_claim_check_095.py` | `substrate/tests/record/test_blob_claim_check.py` | move: the blob claim check |
| `substrate/tests/record/test_encoding.py` | `substrate/tests/record/test_encoding.py` | move: the record's canonical encoding |
| `substrate/tests/record/test_framing.py` | `substrate/tests/record/test_framing.py` | move: the record's frames |
| `substrate/tests/record/test_golden_master_18_360.py` | `substrate/src/substrate/testing.py` gains `assert_matches_committed(fresh, committed)` (`:115-125`); `substrate/examples/tests/test_golden_master.py`; `substrate/tests/agents/test_tool_loop_golden_master.py`; `…/orchestration/applications/test_golden_master.py`; `substrate/research/tests/test_swebench_repair_golden_master.py` | split (card R3): the 18 records (`:35-56`) belong to four owners under rulings 1 and 2: `session`, `best_of_n_verified`, `fanout_review`, `research_sweep`, `pair_coding`, `daily` to orchestration; `tool_loop` and the `code_review` pattern to the agent library; `swebench_repair` to research; nine to the examples. The draft sent all 18 to the examples |
| `substrate/tests/record/test_graph.py` | `substrate/tests/record/test_graph.py` | rewrite (card R3): reads the committed `code_review` and `natural_conversation` records (`:17-18`); reads records `record/support.py` writes: a fan-out-and-cancel topology and a round-robin topology with a Route |
| `substrate/tests/record/test_graph_replay_inspect_on_record_459.py` | `substrate/tests/record/test_record_sources_agree.py` | rewrite (card R3): globs every example record and `tests/golden/parked_session.record` (`:22-25`); runs over `record/support.py`'s records. The parked session check moves with the parked fixture to orchestration |
| `substrate/tests/record/test_inspect.py` | `substrate/tests/record/test_inspect.py` | move: provenance, `view_at`, divergence on its own topology |
| `substrate/tests/record/test_narrate.py` | `substrate/tests/record/test_narrate.py` | rewrite (card R3): `REC` is the `code_review` record (`:16`); `:182` reads `pair_coding_chunked`. Fourteen hand-built-envelope tests (`:105-278`) keep; the rest read a `record/support.py` record, one with a multi-line payload |
| `substrate/tests/record/test_read_last_envelope_310.py` | `substrate/tests/record/test_read_last_envelope.py` | move; defect X4: no SPDX header |
| `substrate/tests/record/test_read_range_268.py` | `substrate/tests/record/test_read_range.py` | move: ranged reads |
| `substrate/tests/record/test_record.py` | `substrate/tests/record/test_record_writer.py` | move: the writer, reader and recovery |
| `substrate/tests/record/test_record_comparator_359.py` | `substrate/tests/record/test_record_comparator.py` | rewrite (card R3): compares against the committed session record and runs `BUNDLED["session"]` (`:32-40`, `:64`); uses a committed record of its own small topology. `golden/name_map.json` (`:40`) stays with it |
| `substrate/tests/record/test_record_integrity_250.py` | `substrate/tests/record/test_record_integrity.py` | move; defect X4: no SPDX header |
| `substrate/tests/record/test_record_read_model_457.py` | `substrate/tests/record/test_record_read_model.py` | rewrite (card R3): the session record (`:40-42`) and every committed record (`:174-187`); a `record/support.py` record that emits all twelve lifecycle kinds keeps `test_every_lifecycle_kind_has_a_struct` honest |
| `substrate/tests/record/test_replay.py` | `substrate/tests/record/test_replay.py` | move: replay on its own topology |
| `substrate/tests/record/test_security_blob_traversal.py` | `substrate/tests/record/test_blob_path_traversal.py` | move: blob digests are never paths |
| `substrate/tests/record/test_sidecar.py` | `substrate/tests/record/test_sidecar.py` | move: off-bus sidecars |
| `substrate/tests/record/test_topology_manifest_461.py` | `substrate/tests/record/test_topology_manifest.py` | rewrite (card R3): parametrises over every `bundled.names()` (`:30`) and runs `code_review` and `natural_conversation` (`:43`); uses `record/support.py`. The vocabulary check (`:128-144`) keeps its `parents[2]` depth |
| `substrate/tests/record/test_unsupported_frame_version_460.py` | `substrate/tests/record/test_unsupported_frame_version.py` | move; defect X2: `test_the_error_is_public_on_the_api` (`:68-69`) asserts `UnsupportedFrameVersion is UnsupportedFrameVersion` |
| `substrate/tests/session/test_active_runtimes.py` | `substrate-ui/tests/orchestration/registry/test_running_handles.py` | move (card M6): `running_handle_at` and descent interrupts; defect X6: patches `Runtime._resume_bootstrap` and reads `reg._running_handles` (`:92-98`, `:104`) |
| `substrate/tests/session/test_application_registry_223.py` | `substrate-ui/tests/orchestration/applications/test_application_manifests.py` | move (card M6): application manifests (ruling 2) |
| `substrate/tests/session/test_attachments_k344.py` | `substrate-ui/tests/orchestration/sessions/test_attachments.py` | move (card M6): a session's message |
| `substrate/tests/session/test_build_332.py` | `substrate-ui/tests/orchestration/runs/test_build.py` | move (card M6): a build run |
| `substrate/tests/session/test_bundles_229.py` | `substrate-ui/tests/orchestration/bundles/test_bundles.py` | move (card M6): bundles |
| `substrate/tests/session/test_bundles_list.py` | `substrate-ui/tests/orchestration/bundles/test_bundle_listing.py` | move (card M6): bundles |
| `substrate/tests/session/test_bundles_stack_271.py` | `substrate-ui/tests/orchestration/bundles/test_bundle_style_stack.py` | move (card M6): bundles |
| `substrate/tests/session/test_callers_hold_330.py` | `substrate-ui/tests/orchestration/runs/test_callers_hold.py` | move (card M6): runs |
| `substrate/tests/session/test_changes_reach_next_prompt_300.py` | `substrate-ui/tests/orchestration/prompts/test_changes_reach_next_prompt.py` (`:90-163`); `support/session_turns.py` (`:36-87`) | split (card P4): `test_handoff_control_334.py:22` imports `Capture, _events, _turn, _whole` from this module |
| `substrate/tests/session/test_ci_session_declaration_465.py` | `substrate-ui/tests/orchestration/sessions/test_scripted_session_declaration.py` | move (card M6): `ci_session_topology`; `ci` is not a word |
| `substrate/tests/session/test_compaction_clearing_292.py` | `substrate-ui/tests/orchestration/prompts/test_compaction_clearing.py` | move (card M6): history compaction |
| `substrate/tests/session/test_compaction_live_293.py` | `substrate-ui/tests/orchestration/prompts/test_compaction_real_drivers.py` | move (card M6): opt-in real-driver compaction |
| `substrate/tests/session/test_compaction_vocabulary_291.py` | `substrate-ui/tests/orchestration/prompts/test_compaction_vocabulary.py` | move (card M6) |
| `substrate/tests/session/test_context_window_chain_294.py` | `substrate-ui/tests/orchestration/drivers/test_context_window.py` (`:1-101`, `:113-129`); `substrate/tests/agents/models/test_stream_parsers.py` (`:104-110`) | split (card R5): `context_windows.py` goes to `orchestration/drivers/context_window.py` (master ruling 4; orchestration plan row for `session/context_windows.py`, card O-13); `test_claudes_stream_reports_its_window` reads the Claude parser alone |
| `substrate/tests/session/test_continued_as_history_351.py` | `substrate-ui/tests/orchestration/prompts/test_continued_as_history.py` | move (card M6) |
| `substrate/tests/session/test_continued_session_source.py` | `substrate-ui/tests/orchestration/prompts/test_continued_session_source.py` | move (card M6) |
| `substrate/tests/session/test_count_claude_tokens_352.py` | `…/orchestration/prompts/test_token_scale.py` (`:1-37`, `:51-122`); `substrate/tests/language/test_token_count.py` (`:39-43`) | split (card R5): `count_tokens` and `CLAUDE_FACTOR` come from `substrate.language.token_count` (`:22`); the session tests are orchestration. Delete `test_four_characters_a_token_is_gone` (`:46-48`): it scans `transcript.py` for two retired names, which git records |
| `substrate/tests/session/test_delegate_per_call_child_session_name.py` | `substrate-ui/tests/orchestration/delegation/test_delegate_to_named_session.py` | move (card M6): delegation |
| `substrate/tests/session/test_delegate_per_call_context.py` | `substrate-ui/tests/orchestration/delegation/test_delegate_context_slice.py` | move (card M6): delegation |
| `substrate/tests/session/test_delegate_reaches_an_ended_or_vanished_session.py` | `substrate-ui/tests/orchestration/delegation/test_delegate_reaches_an_ended_or_vanished_session.py` | move (card M6); defect X4: no SPDX header; defect X5: `:71-94` checks only that the status leaves `ended`, not that the resumed turn is a new run (ruling 6). `scratch_ws` reads `SUBSTRATE_HOME` (`:27-29`), set by the orchestration conftest (P2) |
| `substrate/tests/session/test_delegate_schema_six_fields.py` | `substrate-ui/tests/orchestration/delegation/test_delegate_schema.py` | move (card M6): six fields became six with `children` replacing `baseline` (`:44-51`) |
| `substrate/tests/session/test_delegate_session_child_333.py` | `substrate-ui/tests/orchestration/delegation/test_delegate_child_session.py` | move (card M6): reads `composite_of` (`:48`, `:84`, `:179`, `:283`), which section 7 confines to the `ParentLink` module; the test renames with O-cards' `ParentLink` |
| `substrate/tests/session/test_delegate_via_standing_session.py` | `substrate-ui/tests/orchestration/delegation/test_delegate_via_standing_session.py` | move (card M6); defect X4: no SPDX header |
| `substrate/tests/session/test_dellm_277.py` | `substrate-ui/tests/orchestration/skills/test_dellm.py` | move (card M6): skills |
| `substrate/tests/session/test_environment_baseline_273.py` | `substrate-ui/tests/orchestration/prompts/test_environment_baseline.py` | move (card M6): the baseline fragment |
| `substrate/tests/session/test_fewer_producers_263.py` | `substrate-ui/tests/orchestration/sessions/test_session_producers.py` | move (card M6): the session topology's producers |
| `substrate/tests/session/test_fragment_source_failure_handling.py` | `substrate-ui/tests/orchestration/prompts/test_fragment_source_failure.py` | move (card M6); pin through P3 |
| `substrate/tests/session/test_guidance_mid_session_298.py` | `substrate-ui/tests/orchestration/prompts/test_guidance_mid_session.py` | move (card M6) |
| `substrate/tests/session/test_handoff_control_334.py` | `substrate-ui/tests/orchestration/sessions/test_handoff_control.py` | rewrite (card P4): `:22` imports a test module by bare name, `from test_changes_reach_next_prompt_300 import`, which resolves only through pytest's rootdir insertion; it imports `support.session_turns`. The `handoff` verb (`:98-104`) is the program's (ruling 8) |
| `substrate/tests/session/test_harness_prompt_measured_350.py` | `…/orchestration/prompts/test_harness_prompt_measured.py` (`:1-46`, `:66-173`); `substrate/tests/agents/models/test_stream_parsers.py` (`:47-63`) | split (card R5): `test_the_parser_keeps_the_first_calls_whole_input` reads `ClaudeStreamParser` alone |
| `substrate/tests/session/test_harness_tool_calls_282.py` | `substrate-ui/tests/orchestration/sessions/test_harness_tool_calls.py` | move (card M6): session kinds and history |
| `substrate/tests/session/test_history_by_reference_268.py` | `substrate-ui/tests/orchestration/prompts/test_history_by_reference.py` | move (card M6) |
| `substrate/tests/session/test_hold_table_registry_447.py` | `substrate-ui/tests/orchestration/runs/test_run_table_ownership.py` | move (card M6): the run table |
| `substrate/tests/session/test_interrupt_e2e.py` | `substrate-ui/tests/orchestration/sessions/test_interrupt_end_to_end.py` | move (card M6); pin through P3 |
| `substrate/tests/session/test_interrupt_pending_355.py` | `substrate-ui/tests/orchestration/registry/test_interrupt_pending.py` | move (card M6); defect X6: patches `Runtime._resume_bootstrap` (`:89-95`) and `registry._run_resume_sync` (`:120-127`) |
| `substrate/tests/session/test_kind_constants_match_structs_107.py` | `substrate-ui/tests/orchestration/sessions/test_kind_names.py` | rewrite (card M6): `ToolCall`, `ToolResult`, `FinalAnswer` from the agent library's tool loop, not `substrate.topologies.tool_loop` (`:10-15`); defect X4: no SPDX header |
| `substrate/tests/session/test_language_lines_pairs_by_record_order.py` | `substrate-ui/tests/orchestration/language_view/test_language_lines_record_order.py` | move (card M6); defect X4: no SPDX header |
| `substrate/tests/session/test_length_tone_controls_296.py` | `substrate-ui/tests/orchestration/prompts/test_length_tone_controls.py` | move (card M6) |
| `substrate/tests/session/test_length_tone_live_296.py` | `substrate-ui/tests/orchestration/prompts/test_length_tone_real_model.py` | move (card M6): opt-in real model |
| `substrate/tests/session/test_mcp_channel_284.py` | `substrate-ui/tests/orchestration/mcp_channel/test_mcp_channel.py` | move (card M6); pin through P3 |
| `substrate/tests/session/test_memory_276.py` | `substrate-ui/tests/orchestration/prompts/test_memory.py` | move (card M6): the memory fragment |
| `substrate/tests/session/test_model_classes_278.py` | `substrate-ui/tests/orchestration/drivers/test_model_classes.py` | move (card M6): a session's model class is the choice ruling 4 gives `orchestration/drivers/` |
| `substrate/tests/session/test_model_thinking.py` | `substrate-ui/tests/orchestration/sessions/test_model_thinking.py` | move (card M6); defect X3: `workspace_path="/tmp/session-test"` (`:68`) puts a session outside `tmp_path` |
| `substrate/tests/session/test_native_streaming_frames.py` | `substrate-ui/tests/orchestration/sessions/test_native_streaming_frames.py` | move (card M6) |
| `substrate/tests/session/test_old_continuation_as_history_353.py` | `substrate-ui/tests/orchestration/prompts/test_old_continuation_as_history.py` | move (card M6) |
| `substrate/tests/session/test_parked_session_resumes_under_converted_session.py` | `substrate-ui/tests/orchestration/sessions/test_parked_session_resumes.py` | move (card M6): imports `scripts.gen_parked_session_record` (`:25`) and reads `tests/golden/parked_session.record` (`:27`); the script moves with it to `substrate-ui/scripts/gen_parked_session_record.py` and the fixture, byte for byte, to `substrate-ui/tests/orchestration/fixtures/parked_session.record/` (building blocks section 2a and 2b) |

Card identifiers. Cards in this part are cited across the layer as `1-P1` … `1-M6`, and part 2's as `2-F1` … `2-M2`, because both parts use `R1`–`R7` and `M1`–`M2` for different cards. Stages: 1-P1 to 1-P4, 1-R1, the unit halves of 1-R2, 1-R4 to 1-R8, 1-X1 to 1-X5 (X5 as xfail) and 1-M1 run in stage 2 (`substrate/src/substrate/testing.py` exists today, so 1-P3 needs no other layer); 1-R3's own-record rewrites in stage 2 and its golden-master halves with their owners; 1-M2 to 1-M5 and the pattern halves of 1-R2 in stage 4; 1-X6 and 1-M6 in stage 5. The master plan's T-numbers come from the retired draft and map to no card here; section 5 records that for the master plan.

Counts: 170 rows for 170 paths: 133 moves (some carrying a path anchor or a defect note), 23 splits, 14 rewrites. No row deletes a whole file; one test (`test_count_claude_tokens_352.py:46-48`) is deleted inside a split.

## 3. The checks

Each runs from the worktree root and exits non-zero on a breach.

1. **Coverage.** `python3 substrate-ui/process/planning/2026-12-10-master-refactor/check_coverage.py` counts every path of this part once.
2. **No upward import.** `substrate/scripts/check_test_layers.sh`:
   ```sh
   set -e
   bad=0
   up() { grep -rnE "^\s*(from|import) ($2)" $1 --include='*.py' && bad=1 || true; }
   up "substrate/tests/kernel substrate/tests/library substrate/tests/record substrate/tests/conformance substrate/tests/command_line substrate/tests/support" \
      'substrate\.(agents|models|topologies|session|assay|language)|examples|research|orchestration'
   up "substrate/tests/language" 'substrate\.(agents|models|topologies|session|assay)|examples|research|orchestration'
   up "substrate/tests/agents" 'substrate\.(topologies|session|assay)|examples|research|orchestration'
   up "substrate/examples/tests" 'research|orchestration|substrate\.session'
   up "substrate/research/tests" 'orchestration|substrate\.session'
   exit $bad
   ```
3. **No test imports a test module.** `! grep -rnE "^\s*from (tests\.[a-z_.]+\.)?test_[a-z0-9_]+ import" substrate/tests substrate/examples/tests substrate/research/tests substrate-ui/tests/orchestration`. The bare form catches `test_handoff_control_334.py:22`, which the draft's check missed.
4. **No example record or name in a building-block test.** `! grep -rnE "BUNDLED\[|record_path\(|topologies/\*/records|\"(session|code_review|natural_conversation|pair_coding_chunked|daily)\"" substrate/tests/kernel substrate/tests/library substrate/tests/record substrate/tests/command_line substrate/tests/conformance`.
5. **substrate's tests never reach substrate-ui.** `! grep -rnE "substrate-ui|server\.py|_ui_daemon|substrate_boundary" substrate/tests substrate/examples/tests substrate/research/tests`.
6. **No source scan through `sys.modules`.** `! grep -rn "sys.modules\[" substrate/research/tests substrate/tests`.
7. **No session outside `tmp_path`.** `! grep -rnE "\"/tmp/" substrate/tests substrate-ui/tests/orchestration --include='*.py'`.
8. **Size, width, names, header.** Prints nothing when the target holds:
   ```sh
   homes="substrate/tests substrate/examples/tests substrate/research/tests substrate-ui/tests/orchestration"
   find $homes -name '*.py' | while read f; do
     [ "$(wc -l <"$f")" -le 500 ] || echo "long $f"
     awk -v f="$f" 'length>100{print "wide " f ":" FNR}' "$f"
     head -1 "$f" | grep -q SPDX || echo "header $f"
   done
   find $homes -name '*.py' | grep -E '_k?[0-9]+[a-z]?\.py$|/(cli|e2e|perf|repo|realmodel)[_/.]|_(e2e|perf|repo|cwd|astream)[_.]' | sed 's/^/name /'
   ```
9. **Nothing lost.** Before card P1 and after the last card: `cd substrate && uv run pytest --collect-only -q` and `cd substrate-ui && pytest --collect-only -q tests/orchestration`. The sum of collected ids after equals the sum before, less the one deleted test (`test_four_characters_a_token_is_gone`), plus the tests the defect cards add, each named in its card.

## 4. The cards

Order: the baseline; then shared data (fields before functions: conftests, the frame pin, the shared topologies and helpers); then the rewrites that cut a test off a higher layer; then the defects, each failing first; then the moves. A rewrite names what holds it: the test's own assertions, check 9's count, and the ten committed frame fixtures under `substrate/tests/fixtures/characterization/` where it pins frames.

**P1. Baseline.** Record collected ids and pass or fail of both suites into `substrate-ui/process/planning/2026-12-10-master-refactor/baseline-substrate-tests.txt`. Gate for every later card: check 9.

**P2. Three conftests.** Owner of data: each test session's state. `conftest.py:32-108` (`_TEST_HOME`, `_remove_test_substrate_home`, `_snapshot`, `no_escape_guard`) to `substrate-ui/tests/orchestration/conftest.py`; `:191-207` (`pytest_collection_modifyitems`) to `substrate/research/tests/conftest.py`; `:111-188` stays. Gates: a planted write under the real `~/.substrate` in a new test, `test_no_escape_guard_catches_a_write`, fails the guard; `SWEBENCH_HARNESS_ENABLE` unset still skips the two `swebench_harness` tests (`test_assay_swebench_harness_binding.py:87, :122`, `test_container_solve_and_grade_arm_end_to_end.py:63`). Until the orchestration tests move (M6), the state root stays in substrate's conftest too, because `test_delegate_reaches_an_ended_or_vanished_session.py:27-29` and `test_delegate_via_standing_session.py:46-48` read it.

**P3. The frame pin in `substrate/src/substrate/testing.py`.** Rewrite. Owner of data: the committed fixture. Fields first: the scrub list becomes `normalize(envs, *, workspace_paths=(), drop_fields=("wall_ms",))`; then `pin_frames(fresh, fixture: Path, *, order_invariant=False)` reads the regenerate flag `SUBSTRATE_REGENERATE_FIXTURES`. Spec it rewrites: the module docstring `_characterization_361.py:3-31`. Held by: each of the ten fixtures compares empty before and after, run from its seven callers (`test_cli_failure_surfacing.py:115`, `test_failure_frames` ×3, `test_resume.py:174`, `test_language_producer_310.py:189`, `test_fragment_source_failure_handling.py:120`, `test_interrupt_e2e.py:211`, `test_mcp_channel_284.py:214`), and `test_planted_change_to_a_failure_frame_is_caught` still finds `(4, "view")`. `settings_change.frames.json` belongs to part 2's caller.

**P4. Shared test data out of test modules.** Moves, no behaviour change. `pause_resume.py` from `test_resume.py:36-106`; `robustness_topologies.py` from `test_robustness.py`; `typed_ensemble.py` (new, the shapes `r1_ensemble_declared` provides: `Candidate`, `Verdict`, `Adjudicate`, `member`, `adjudicator`, `ensemble_declared`); `case_results.py` from `test_assay_report.py:26-44, 528-570`; `support/session_turns.py` from `test_changes_reach_next_prompt_300.py:36-87`, which the nine session files with the same `Capture` and `_turn` (`test_dellm_277.py:27-57`, `test_guidance_mid_session_298.py:20-50`, `test_length_tone_controls_296.py:40-71`, three language-view files) adopt in M6. Gate: check 3; check 9 with no count change.

**R1. Kernel tests off sessions.** Split `test_append_at_rest_k340.py` and `test_cancel_before_start_354.py` at the lines in section 2. The kernel halves drop `DeterministicResponder`, `session_topology`, `SessionRegistry`, `session_config` (`test_append_at_rest_k340.py:27-40`, `test_cancel_before_start_354.py:26-33`). Held by the eleven assertions of the kernel halves unchanged; the session halves run unchanged in place until M6.

**R2. Building-block tests off examples and patterns.** `test_typed_topology_365.py`, `_typed_topology_negatives_365.py`, `test_joins_449.py`, `test_join_rest_of_fanin_450.py`, `test_to_registration_464.py`. Each unit stays on `typed_ensemble.py` or its own data; each observation goes to its owner. Held by: every original assertion appears in one half, listed in the card; `mypy --strict` still flags the four mistakes (`test_typed_topology_365.py:92-101`). The `best_of_n` half waits for the agent library's patterns package (stage 4); the unit half lands in stage 2.

**R3. Record tests on their own records.** `test_graph.py`, `test_narrate.py`, `test_record_comparator_359.py`, `test_record_read_model_457.py`, `test_topology_manifest_461.py`, `test_graph_replay_inspect_on_record_459.py`, and the golden-master split. Fields first: `record/support.py` defines four topologies (fan-out with cancel; round-robin with a Route and a View; a multi-line payload; one that emits all twelve lifecycle kinds) and the script that writes their committed records under `substrate/tests/fixtures/records/`. Then each test reads them. Held by: each test's assertions, restated for the new record where a count changes (for example `test_graph.py:24-31` names six `code_review` kinds; the fan-out record names its own), each restatement listed in the card. The golden-master halves land with their owners' moves: M5 for examples, M3 for `tool_loop` and `code_review`, M6 for the six orchestration topologies, M4 for `swebench_repair`.

**R4. Command-line tests off examples.** `test_cli_failure_surfacing.py:65-70, 96-101, 119-126` register a clean topology of their own; `test_main_module.py:15-23` replays a record it writes. Held by the same exit codes and output strings.

**R5. Mixed-layer files split.** Twelve files at the line ranges in section 2: `test_cli.py`, `test_errors_name_the_value_297.py`, `test_producer_runs_from_declaration.py`, `test_harness_reasoning_stream.py`, `test_harness_stream_283.py`, `test_harness_prompt_measured_350.py`, `test_context_window_chain_294.py`, `test_language_catalog_312.py`, `test_language_vocabulary_309.py`, `test_language_lines_308.py`, `test_count_claude_tokens_352.py`, `test_mad_lib_wizard_232.py`. Pure moves of test functions; each half lands with its home's move card. Gate: check 9, less the one deleted test.

**R6. Two files over 500 lines.** `test_assay_report.py` into three; `test_robustness.py` into three, with `robustness_topologies.py` from P4. Pure moves; gate check 8 and check 9 with no count change.

**R7. Coding references as data.** `test_coding_problems.py:18-173` to `coding_references.toml`, read with `tomllib`. Held by `test_bank_is_nontrivial_and_each_problem_has_a_reference` (`:176-181`) and the 58 parametrised `test_reference_passes_both_gates` cases.

**R8. Path anchors.** Every read by `__file__` depth in this part: `test_confirmatory_runner_exception_scope.py:48-50, 70-72`, `test_image_pull_events.py:22-24`, `test_per_cell_timeout.py:59-61`, `test_errors_name_the_value_297.py:118`, `test_golden_master_18_360.py:58`, `test_graph_replay_inspect_on_record_459.py:22`, `test_record_comparator_359.py:32-40`, `test_record_read_model_457.py:40-42, 175`, `test_guidance_generic_287.py:18`, `test_harness_stream_283.py:38`, `test_context_window_chain_294.py:33`, `test_parked_session_resumes_under_converted_session.py:27`. Each home's conftest gives one `repository_root` fixture, or the path comes from the imported module's `__file__`. Lands inside each file's move card.

**Defect cards.** Each is its own card. Where it changes what a test proves, the corrected test fails first, then passes.

- **X1. Source scans that depend on test order.** `test_harness_events.py:74` and `test_container_events.py:118-119` read `sys.modules[...]` without importing. Run alone (`pytest -k test_harness_source_contains_five_event_kinds`) the first raises `KeyError`. Fix: import the module in the test. Gate: check 6; both tests pass run alone.
- **X2. Tests that claim more than they check.** `test_cli_signals_220.py:5-16` claims SIGINT and SIGHUP handler tests; add `test_sigint_during_a_turn_posts_an_interrupt` and `test_sighup_exits_and_leaves_the_session_parked` by sending the signal to the REPL's handler, or strike the claim. `test_unsupported_frame_version_460.py:68-69` asserts identity with itself; it asserts `substrate.UnsupportedFrameVersion` once the public API card lands. `test_cli.py:5-9` claims an import rule; the sentence goes, since section 7's import-linter contract holds that rule.
- **X3. A session written outside `tmp_path`.** `test_model_thinking.py:68`. Fix: `str(tmp_path / "ws")`. Gate: check 7.
- **X4. Eight files without the SPDX header.** `test_cli_responder_cancel_102.py`, `test_producer_timeout_error.py`, `test_read_last_envelope_310.py`, `test_record_integrity_250.py`, `test_delegate_reaches_an_ended_or_vanished_session.py`, `test_delegate_via_standing_session.py`, `test_kind_constants_match_structs_107.py`, `test_language_lines_pairs_by_record_order.py`. Gate: check 8's header line.
- **X5. Two tests pin what ruling 6 reverses.** `test_append_at_rest_k340.py:122-131` asserts `append_at_rest` on a finalised record raises `RecordNotAtRestError` matching `RunFinalised`; under ruling 6 an `ExternalEvent` on a finalised record starts a new run. `test_delegate_reaches_an_ended_or_vanished_session.py:71-94` checks only that the status leaves `ended`. This card writes the failing tests first: `kernel/test_run_finalised_is_terminal.py` (each `RunFinalised` closes a distinct run id; no frame of a run follows its `RunFinalised`; an append to a finalised record writes a new `RunStarted` first) and the orchestration half on the resumed session. Both land marked `pytest.mark.xfail(strict=True, reason="ruling 6; fixed by B9")` (orchestration half: O-18), so CI and the commit hook (master §7) pass between stage 2 and the fix; the fix card removes the marker, and the strict flag fails the suite if the fix lands without removing it. The old pin `test_append_at_rest_k340.py:122-131` is deleted in B9's commit, not before. Fixes are building-blocks B8, B9 and orchestration O-18. The draft's D1 and D2 are this card's two halves; D2's save test belongs to part 2's workspace rows.
- **X6. Tests reach into kernel and registry private names.** `test_cancel_before_start_354.py:57-66` patches `Runtime._flush_scheduled`; `test_active_runtimes.py:92-98` and `test_interrupt_pending_355.py:89-95` patch `Runtime._resume_bootstrap`; `test_interrupt_pending_355.py:120-127` patches `registry._run_resume_sync`; `test_active_runtimes.py:104-184` reads and writes `reg._running_handles`. Once these files live in substrate-ui, section 7's "nothing imports a name starting `_`" forbids the first three. Fix, under ruling 11: the building blocks' public fault seam in `substrate.testing` replaces the `Runtime` patches, and orchestration's test-support seam replaces `registry._run_resume_sync` and `reg._running_handles`. Lands in M6, after both seams exist.

**Moves.** Each passes the moved-lines diff and check 8; its callers, fixtures and baselines follow in the same commit.

- **M1. Building-block moves.** `kernel/`, `library/`, `record/`, `conformance/`, `command_line/`, with the renames in section 2. Stage 2.
- **M2. Text measures.** Six files and four halves to `substrate/tests/language/` (ruling 3). Stage 4, with the text-measures card.
- **M3. Agent library.** `models/` and the parser halves to `substrate/tests/agents/models/`; the best-of-n and code-review joins and the `tool_loop` and `code_review` golden-master halves to `agents/`. Stage 4, after A1–A4.
- **M4. Research.** `assay/` to `substrate/research/tests/assay/`; the research conftest; `test_score_command.py`. Stage 4.
- **M5. Examples.** The examples' join observations, golden master and declaration count. Stage 4, after the demos leave the package.
- **M6. Orchestration.** The whole session, command-line and language-view files and the orchestration halves into `substrate-ui/tests/orchestration/`, after the orchestration package exists and its first card moves `session/`. The command-line tests move with ruling 8's verbs. The seven pinning tests call `substrate.testing.pin_frames` with substrate-ui's own fixture folder; five fixtures (`fragment_source_failure`, `interrupt_e2e`, `mcp_write_file`, `language_producer`, `settings_change`) move with them; `cli_failure`, `kernel_error`, `resume`, `stuck_quiescent`, `view_failure` stay. Stage 5, card T19 of the master plan.

## 5. What this layer needs, and where the full read contradicts

**From other layers.**

- Building blocks: `substrate/src/substrate/testing.py` takes `normalize`, `pin_frames` and `assert_matches_committed` (P3, R3); the public API names `UnsupportedFrameVersion` (X2); B8 and B9 for X5; the public fault seam of ruling 11 (X6).
- Agent library: `ModelRequest`, `ModelResponse`, `ModelUsage`, `Responder` out of `kernel/event.py` (A1), so `test_producer_runs_from_declaration.py:50` stops importing them from the kernel; `agents/command_line/stream_parsers.py` (A4); the tool loop's `ToolCall`, `ToolResult`, `FinalAnswer` at their new path (`test_kind_constants_match_structs_107.py:10-15`); `agents/patterns/best_of_n` with a `Verdict` of its own, because `test_joins_449.py:17-18` shows `best_of_n.VERDICTS` keyed on `topologies.coding_flow.Verdict`, an example's type.
- Orchestration: the package at `substrate-ui/orchestration/` with `drivers/` (holding `drivers/context_window.py`, ruling 4), the registry and delegation; the parked-session fixture and `scripts/gen_parked_session_record.py`; `ParentLink` replacing `composite_of` in `test_delegate_session_child_333.py`; O-18 for X5.
- Part 2: `support/session_build.py`, `support/_text.py`, `support/tool_bytes.py`, `support/plain_respond_to.py`, `support/async_respond_to.py`, `support/frozen_model_calls.py` and `support/_ui_daemon.py` are imported by 42 files in this part (`session_config` alone by 34). Their homes gate M3 and M6. If part 2 deletes `frozen_model_calls.py`, the byte-identity tests `test_model_request_395.py:34-55` and `test_respond_to_adapters_396.py:100-120` go with it; the rest of both files stays.
- Test harness: substrate-ui's `pytest.ini` collects `tests/orchestration/`; its CI installs substrate so `substrate.testing` imports.

**Where the full read contradicts the master plan.**

1. **Settled by ruling 11.** The private patches (`test_cancel_before_start_354.py:57-66`, `test_active_runtimes.py:92-98`, `test_interrupt_pending_355.py:89-95, 120-127`) go through the public fault seams; card X6 follows it.
2. **Stage 2 lists T6 as needing no other layer; half of it does.** `test_joins_449.py:78-107` and `test_join_rest_of_fanin_450.py:49-93` observe `best_of_n` (ruling 1, agent library), `research_sweep` (ruling 2, orchestration), `code_review` and `code_evolution` (examples). Only the unit halves can land in stage 2; the observations wait for stages 4 and 5. Card R2 is split that way.
3. **Settled by ruling 8.** `score` goes to the research; `test_score_command.py` follows it.
4. **Settled by ruling 3.** The measures stay in `substrate/src/substrate/language/`, as the building-blocks plan's rows for `language/__init__.py` through `text.py` now map them. The ten text-measure tests here go to `substrate/tests/language/`; the draft's `research/tests/language/` is dropped.
5. **Ruling 6 reverses a pinned kernel behaviour.** `test_append_at_rest_k340.py:122-131` pins that a finalised record refuses an append. Ruling 6 governs; card X5 rewrites the test first, before B9 changes the kernel.
6. **Section 7's `composite_of` rule reaches tests.** "No `composite_of` … outside the `ParentLink` module" catches `test_delegate_session_child_333.py:48, 84, 179, 283` once the test lives in substrate-ui. The test follows the `ParentLink` card; it is not exempt.

The draft departs from the code or the rulings in these rows, which this part corrects: the conftest split (two homes, not three), `test_joins_449` (best-of-n is a pattern), the golden master (four owners), `test_graph_replay_inspect_on_record_459` and `test_cli_failure_surfacing` (both read example records), `test_guidance_generic_287` (orchestration texts), the six text-measure rows (ruling 3), the two harness-stream files (parsers are the agent library's), and `test_handoff_control_334` (a bare test-module import its check 3 regex missed).
