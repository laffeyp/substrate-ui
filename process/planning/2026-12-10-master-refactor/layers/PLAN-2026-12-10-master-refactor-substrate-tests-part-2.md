# PLAN — the master refactor: substrate's tests, part 2 of 2

*2026-12-10. Layer plan under `PLAN-2026-12-10-master-refactor.md`, whose section 6 rulings bind it. Scope: the 157 paths in `../coverage/reading/part-substrate-tests-2.txt` (58 under `tests/session/`, 83 under `tests/topologies/`, 14 under `tests/support/`, `tests/substrate_ui_boundary_names.py`, `tests/test_substrate_ui_boundary_contract.py`). Part 1 maps the rest of the layer. The earlier draft `PLAN-2026-12-10-master-refactor-substrate-tests.md` was checked against the code, not used as a source; where this plan differs from it, section 6 says so.*

**Read in full: 157 of 157 files.** Every file was read with `Read`, start to end; `test_tool_args_rest_of_suite_433.py` (853 lines), `test_tool_args_substrate_tools_436.py` (633) and `test_tool_loop_topology.py` (700) with `allow_large`. The master plan was read in full; the earlier draft in two reads (lines 1–323, 324–482).

## 0. The rule

A test sits with the code it tests, and the code sits where the master plan's layers put it. Two facts from the full read shape the rest:

- Many files test two things. A file whose functions test different layers splits by function, with line ranges in section 2. 17 test files split, and one support file (`tool_bytes.py`).
- A test is placed by its subject, not by its harness. A test that drives a bash tool through a `SessionRegistry` only to own the task table is an agent-library tool test plus one registry test (`test_background_commands_103.py`: lines 50–115 and 161–205 call `T._bash` directly; only 117–158 touch the registry).

## 1. The target

A test file writes nothing beyond its `tmp_path`, so "state it alone writes" names state beyond that. Each test package is one module of the target; each support module is listed on its own. Line counts are of the files landing there from this part, after the splits; every file stays under 500 lines at 100 columns.

| Path | Noun | Decision hidden | State it alone writes | May import | Est. lines |
|---|---|---|---|---|---|
| `substrate/src/substrate/agents/testing/responders.py` | a scripted responder | how a scripted responder answers `respond(ModelRequest)` and meters a word-count `ModelUsage` | none | `substrate`, `substrate.agents` | 90 |
| `substrate/src/substrate/agents/testing/tool_arguments.py` | a recorded tool call | how a recorded positional list is decoded and run against a tool; where the tool-schema fixture is read | none | `substrate`, `substrate.agents` | 100 |
| `substrate/tests/agents/tools/` | file, shell, web and calculator tools | each tool's argument decode, caps, deadlines, environment, background tasks, cancellation | `tmp_path` workspaces; background processes it stops in teardown | building blocks, `substrate.agents`, `substrate.agents.testing` | 13 files, largest 320 |
| `substrate/tests/agents/tool_loop/` | the tool loop and its Event kinds | the loop's step budget, typed failures, progress frames, `ToolContext`, call parsing, output caps, its declared form | `tmp_path` records | as `tools/` | 7 files, largest 400 |
| `substrate/tests/agents/models/` | model adapters | Ollama request shape, context-length lookup, CLI responder call shape and failures | none | as `tools/` | 3 files, largest 120 |
| `substrate/tests/agents/patterns/` | reusable topology patterns (ruling 1) | `best_of_n` loop outcomes and its Fragment's shape; `code_review` whole; `coding_flow` with its gate and task | `tmp_path` records | as `tools/` | 8 files, largest 390 |
| `substrate/examples/tests/` | the demo topologies | each demo's behaviour, declared form, determinism, committed-record currency, `run --topology-module` and `replay` over example records | `tmp_path` | building blocks, agent library, `examples` | 24 files, largest 390 |
| `substrate/research/tests/swebench/` | the SWE-bench solver | localize, reproduce, repair, select, apply, firewall, its committed record | `tmp_path` repositories | building blocks, agent library, `research` | 15 files, largest 245 |
| `substrate/research/tests/assay/` (one file from this part) | the agency scorer | trajectory labels and scores | none | as above | 150 |
| `substrate/tests/command_line/` (one file from this part) | the CLI that runs a topology | the error for a `--topology-module` that does not import | none | building blocks | 15 |
| `substrate/tests/record/` (one file from this part) | the record | `read_first_envelope` reads one frame | `tmp_path` records | building blocks | 25 |
| `substrate/tests/test_public_api.py` | the public API | which names substrate promises | none | building blocks, agent library | 60 |
| `substrate-ui/tests/orchestration/support/session_build.py` | a test `SessionConfig` | the three defaults deterministic sessions share | none | `orchestration` | 38 |
| `substrate-ui/tests/orchestration/support/registry_build.py` (new) | a test `SessionRegistry` | the deterministic session factory and the one-turn helper five test files copy today | none | `orchestration`, `substrate.agents.testing` | 50 |
| `substrate-ui/tests/orchestration/support/sandbox.py` | the real-model sandbox | the path jail, the `sandbox-exec` profile, the `urlopen` stub | none | `orchestration`, public `substrate.agents` tool names | 270 |
| `substrate-ui/tests/orchestration/session/` | a session as a Run | turns, returns, failures, termination, triggers, the turn reducer, its declared form and committed record | `tmp_path` records | `orchestration`, `substrate` public API, `substrate.testing`, `substrate.agents.testing`, support | 20 files, largest 466 |
| `…/prompts/` | prompts | fragments, windows, compaction, system channel, reminder line, prompt vocabulary | as `session/` | as `session/` | 21 files, largest 202 |
| `…/registry/` | the session registry | boot scan, names, collisions, lazy turn index, lock timeout | `tmp_path` sessions | as `session/` | 9 files, largest 233 |
| `…/delegation/` | delegation | the delegate tool's arguments | `tmp_path` sessions | as `session/` | 1 file, 140 |
| `…/bundles/` | bundles | shipped bundles and their golden heads | none | as `session/` | 2 files, 118 |
| `…/skills/` | skills | the skill tool's arguments | `tmp_path` repositories | as `session/` | 1 file, 80 |
| `…/workspace/` | the workspace's git rules | repository on open, plain folders, worktrees | `tmp_path` folders | as `session/` | 2 files, 140 |
| `…/session_runs/` | a session's runs | build, review, run tools, run sessions, run vocabulary | `tmp_path` repositories | as `session/` | 6 files, largest 300 |
| `…/applications/` | the program's applications (ruling 2) | fanout_review, best_of_n_verified, research_sweep: behaviour, failures, declared form, manifests, committed records | `tmp_path` | as `session/`, `substrate.agents` patterns | 12 files, largest 259 |
| `…/background_work/` | background tasks owned by a session | a session's end or delete stops its tasks; the model is told when one ends | `tmp_path`; processes it stops | as `session/` | 3 files, largest 160 |
| `…/tools/` | the harness tools (`run_topology`, `inspect_record`, list tools) | tool bodies, cursors, caps, argument decode | `tmp_path` records | as `session/` | 5 files, largest 420 |
| `…/drivers/` | the choice of a session's model (ruling 4) | context-window resolution: config, probe, TTL cache | `tmp_path` config | as `session/` | 3 files, largest 170 |
| `substrate-ui/tests/daemon/test_python_home.py` | the packaged app's Python home | `release_python_home` and `own_interpreter_env` | the process environment, restored by `monkeypatch` | the daemon's process module | 30 |

Module count: 26. No `real_model/` folder: a real-model test sits with its subject and carries the `realmodel` marker (`pyproject.toml:107`) and a `_real_model` name suffix, as part 1 does (`prompts/test_compaction_real_drivers.py`, `prompts/test_length_tone_real_model.py`). `substrate/src/substrate/agents/testing/` is a package of two modules, one per noun: `substrate/src/substrate/agents/testing/responders.py` (scripted and plain responders, `joined_prompt`) and `substrate/src/substrate/agents/testing/tool_arguments.py` (`positional`, `run_decoded`, `cancel_ctx`, `outcome`, the schema fixture read).

## 2. The mapping

One row per file in the part, path as listed. Files drop their sprint suffix. "Move" is a pure move checked by `git diff --color-moved`; "rewrite" names its card in section 5.

| Path | Goes to | Move / rewrite / delete, and why |
|---|---|---|
| `substrate/tests/session/test_plain_folder_349.py` | `…/workspace/test_plain_folder.py` | move: `make_repository=False` is a workspace git rule |
| `substrate/tests/session/test_prompt_built_once_261.py` | `…/prompts/test_prompt_built_once.py` | move: one prompt per call, on the record |
| `substrate/tests/session/test_prompt_fragment_bundle.py` | `…/prompts/test_prompt_fragment_bundle.py` | move: tests the bundle sources of `session_prompt_producer` (lines 111, 147, 156), a prompt source, not bundle loading |
| `substrate/tests/session/test_prompt_fragment_interrupt.py` | `…/prompts/test_prompt_fragment_interrupt.py` | move |
| `substrate/tests/session/test_prompt_fragment_parent_context.py` | `…/prompts/test_prompt_fragment_parent_context.py` | move |
| `substrate/tests/session/test_prompt_fragment_role.py` | `…/prompts/test_prompt_fragment_role.py` | rewrite (card R4): `_SHIPPED_PROMPTS` at lines 42–44 climbs three parents from the test file to `src/substrate/session/prompts`; after the move it reads the prompts folder from the roles module |
| `substrate/tests/session/test_prompt_fragment_tools_suite.py` | `…/prompts/test_prompt_fragment_tools_suite.py` | move |
| `substrate/tests/session/test_prompt_window_261.py` | `…/prompts/test_prompt_window.py` | move |
| `substrate/tests/session/test_realmodel_delegate_standing.py` | `…/delegation/test_delegate_standing_real_model.py` | move: `pytestmark = realmodel` (line 57) |
| `substrate/tests/session/test_realmodel_prompt_composition.py` | `…/prompts/test_prompt_composition_real_model.py` | move |
| `substrate/tests/session/test_realmodel_reply_usage_262.py` | `…/session/test_reply_usage_real_model.py` | move |
| `substrate/tests/session/test_realmodel_session_compaction.py` | `…/prompts/test_session_compaction_real_model.py` | rewrite (card R6): `_Observed` (lines 81–125) overrides `OllamaResponder._achat` and calls `self._request`, two private agent-library names |
| `substrate/tests/session/test_reminder_line_and_session_changed_274.py` | `…/prompts/test_reminder_line_and_session_changed.py` | move |
| `substrate/tests/session/test_render_cli_config_context.py` | `…/drivers/test_command_line_context_tokens.py` | move: `resolve_driver_context_tokens` and the config file are the choice of a session's model (ruling 4) |
| `substrate/tests/session/test_render_ollama_context_lookup.py` | lines 36–115 → `substrate/tests/agents/models/test_ollama_context_tokens.py`; lines 31–33, 36–64, 118–180 → `…/drivers/test_context_tokens_cache.py` | rewrite (card R5): split; `OllamaResponder.context_tokens()` is the adapter, the TTL cache and fallback are the resolver; the stub (36–64) is copied to both |
| `substrate/tests/session/test_render_ollama_context_lookup_realmodel.py` | `…/drivers/test_context_tokens_lookup_real_model.py` | move: every test calls the resolver |
| `substrate/tests/session/test_render_seed_alone_exceeds.py` | `…/prompts/test_seed_alone_exceeds.py` | move |
| `substrate/tests/session/test_reply_and_return_262.py` | `…/session/test_reply_and_return.py` | move |
| `substrate/tests/session/test_respond_streaming_frames.py` | `…/session/test_respond_streaming_frames.py` | rewrite (card R6): imports `ToolStreamEvent` from `substrate.models.models` (line 17) and calls `OllamaResponder._usage` (lines 99, 246) |
| `substrate/tests/session/test_review_331.py` | `…/session_runs/test_review.py` | rewrite (card R6): line 232 imports `_named_to_positional` from `substrate.tools.tools` |
| `substrate/tests/session/test_role_prompt_resolver.py` | `…/prompts/test_role_prompt_resolver.py` | move |
| `substrate/tests/session/test_run_session_329.py` | `…/session_runs/test_run_session.py` | move |
| `substrate/tests/session/test_run_vocabulary_327.py` | `…/session_runs/test_run_vocabulary.py` | move |
| `substrate/tests/session/test_session_continued_347.py` | `…/session/test_session_continued.py` | rewrite (card F2): its factory (lines 28–50) becomes `registry_build` |
| `substrate/tests/session/test_session_declared_389.py` | `…/session/test_session_declared.py` | rewrite (card R2): lines 131–140 pin the private `_tool_factory` borrow and are deleted; lines 143–161 read `bundled.record_path("session")`, which becomes orchestration's committed record; `tests/golden/name_map_session_389.json` moves with it |
| `substrate/tests/session/test_session_open_fragments_265.py` | `…/prompts/test_session_open_fragments.py` | move |
| `substrate/tests/session/test_session_prompt_vocabulary_v02.py` | `…/prompts/test_prompt_vocabulary.py` | rewrite (cards D2, R2): lines 85–92 compare each name with itself; lines 120–127 filter structs by module suffixes (`.delegate`, `.application_registry`, `.bundles`) that change when the modules move |
| `substrate/tests/session/test_session_record_turns.py` | `…/session/test_session_record_turns.py` | rewrite (card R2): reads the `daily` example record (line 52), contrary to ruling 2; imports `FinalAnswer` from `substrate.topologies.tool_loop` (line 46); record paths built from `src/` (lines 48–53) |
| `substrate/tests/session/test_session_registry_boot_scan_concurrent_319.py` | `…/registry/test_boot_scan_concurrent.py` | move |
| `substrate/tests/session/test_session_registry_boot_scan_restart.py` | `…/registry/test_boot_scan_restart.py` | move: `scratch_ws` (lines 40–42) needs the orchestration conftest's `SUBSTRATE_HOME` |
| `substrate/tests/session/test_session_registry_by_name.py` | `…/registry/test_by_name.py` | move |
| `substrate/tests/session/test_session_registry_consolidated_099.py` | `…/registry/test_registry_consolidated.py` | rewrite (card F2): lines 140–156 repeat `test_session_registry_lazy_turn_index.py` lines 15–40 and are deleted; factory (40–54) becomes `registry_build` |
| `substrate/tests/session/test_session_registry_core.py` | `…/registry/test_registry_core.py` | move |
| `substrate/tests/session/test_session_registry_lazy_turn_index.py` | `…/registry/test_lazy_turn_index.py` | move |
| `substrate/tests/session/test_session_registry_name_collision.py` | `…/registry/test_name_collision.py` | move: `scratch_ws` (lines 30–32) as above |
| `substrate/tests/session/test_session_shapes_both_read_260.py` | `…/session/test_record_shapes_both_read.py` | rewrite (card D5): lines 92–95 read `delegate.py`'s source and count `turn_replies(`; deleted |
| `substrate/tests/session/test_session_started_instrument.py` | `…/session/test_session_started_instrument.py` | move |
| `substrate/tests/session/test_session_topology_bundled.py` | `…/session/test_session_scripted_record.py` | rewrite (cards R2, D3): `bundled.BUNDLED["session"]` (lines 41–48, 73) leaves with ruling 2; line 111 is a bare `assert_sequence` expression that asserts nothing; lines 67–71 and 89–93 skip on a missing fixture |
| `substrate/tests/session/test_session_topology_e2e.py` | `…/session/test_session_topology_three_turns.py` | move: `e2e` is not a word; `tests/fixtures/three_turns.json` (line 58) moves with it |
| `substrate/tests/session/test_session_topology_end_to_end.py` | `…/session/test_session_topology_scripted_turns.py` | move: renamed apart from `_e2e`; it drives scripted tool turns through `.resume()` |
| `substrate/tests/session/test_session_topology_failure_modes.py` | `…/session/test_session_topology_failure_modes.py` | move (466 lines) |
| `substrate/tests/session/test_session_topology_refuses_all_completed.py` | `…/session/test_session_topology_refuses_all_completed.py` | move |
| `substrate/tests/session/test_session_turn_numbering.py` | `…/session/test_session_turn_numbering.py` | rewrite (card F2): line 20 imports `_registry`, `_turn` from another test module |
| `substrate/tests/session/test_session_vocabulary_constants.py` | `…/session/test_session_vocabulary_constants.py` | move |
| `substrate/tests/session/test_settings_change_characterization_361.py` | `…/session/test_settings_change.py` | rewrite: line 29 imports `tests._characterization_361`; it calls `normalize` and `pin_frames` from `substrate.testing` after card 1-P3; `settings_change.frames.json` moves with it |
| `substrate/tests/session/test_shipped_bundles_231.py` | `…/bundles/test_shipped_bundles.py` | move |
| `substrate/tests/session/test_standard_bundle_275.py` | `…/bundles/test_standard_bundle.py` | move: `tests/golden/heads/` (line 25) moves with it |
| `substrate/tests/session/test_system_channel_272.py` | lines 1–127, 153–168 → `…/prompts/test_system_channel.py`; lines 130–151 → `substrate/tests/agents/models/test_system_channel_requests.py` | rewrite (card R5): split; lines 130–151 test `CliResponder._call` and `OllamaResponder._request`, the adapters' own request shape |
| `substrate/tests/session/test_termination_set_once_453.py` | `…/session/test_termination_set_once.py` | move |
| `substrate/tests/session/test_tools_on_the_pattern_339.py` | `…/session_runs/test_tools_say_what_comes_next.py` | move |
| `substrate/tests/session/test_transcript_final_once_116.py` | `…/prompts/test_transcript_final_once.py` | move |
| `substrate/tests/session/test_trigger_names_264.py` | `…/session/test_trigger_names.py` | rewrite (card D1): `_PACKAGE` (line 30) names `src/substrate/topologies/session`, which does not exist; the glob at line 95 finds no file and lines 86–108 pass on nothing |
| `substrate/tests/session/test_turn_counted_once_357.py` | `…/prompts/test_turn_counted_once.py` | move |
| `substrate/tests/session/test_turn_failure_state_101.py` | `…/session/test_turn_failure_state.py` | rewrite (card F2): `_registry`, `_turn` (lines 41–69) move to `support/registry_build.py` |
| `substrate/tests/session/test_turn_lock_timeout_356.py` | `…/registry/test_turn_lock_timeout.py` | move |
| `substrate/tests/session/test_turn_returns_once_under_streaming_guard.py` | `…/session/test_turn_returns_once_under_streaming_guard.py` | move |
| `substrate/tests/session/test_turn_state_advance.py` | `…/session/test_turn_state_advance.py` | rewrite (card R2): `ToolCall`, `ToolResult` from `substrate.topologies.tool_loop` (line 54); committed-record paths from `src/` (lines 57–61) |
| `substrate/tests/session/test_workspace_315.py` | `…/workspace/test_workspace.py` | move |
| `substrate/tests/substrate_ui_boundary_names.py` | none | delete (card R7): the hand-copied list dies with `substrate_boundary.py`; its docstring says 104 pairs and 31 paths, line 27 says 115 and 41, the list holds 118 and 42 |
| `substrate/tests/support/__init__.py` | `substrate/tests/support/__init__.py` (part 1's support package) | rewrite: the docstring names `_sandbox`, `_text`, `_ui_daemon`, which leave; a package marker, not a module of the target |
| `substrate/tests/support/_sandbox.py` | `…/support/sandbox.py` | rewrite (cards D6, R6): `monkeypatch_sessions_base` (lines 298–320) loads `substrate_ui.server` by `importlib`, a module that does not exist, so it always no-ops, and no file calls it; lines 57–74 import six private tool bodies |
| `substrate/tests/support/_text.py` | `…/support/session_build.py` (the word list, as `varied_text`) | move: five session test files import it; a 24-line word list hides no decision of its own and joins the module that builds deterministic session input |
| `substrate/tests/support/_ui_daemon.py` | none | delete: its importers are the chat tests (part 1), which move into substrate-ui and import `server.py` from their own repository |
| `substrate/tests/support/async_respond_to.py` | `substrate/src/substrate/agents/testing/responders.py` | move (card F1) |
| `substrate/tests/support/delegate_pre_seam_434.py` | none | delete (card R3): a frozen copy of `delegate.py` kept as the old side of a finished migration |
| `substrate/tests/support/frozen_model_calls.py` | `substrate/src/substrate/agents/testing/responders.py` (`joined_prompt`, lines 15–18) | rewrite (card F1): `call_responder` and `call_responder_metered` (lines 21–82) serve only `scripted_respond_to`, which nothing imports; part 1's `test_model_request_395.py` and `test_respond_to_adapters_396.py` import the module and are checked in F1 |
| `substrate/tests/support/manifest_field.py` | none | delete: no file imports it (grep over `tests/`) |
| `substrate/tests/support/plain_respond_to.py` | `substrate/src/substrate/agents/testing/responders.py` | move (card F1) |
| `substrate/tests/support/scripted_respond_to.py` | none | delete: no file imports it (grep over `tests/`) |
| `substrate/tests/support/session_build.py` | `…/support/session_build.py` | move: builds `SessionConfig`, an orchestration type; 74 test files import it |
| `substrate/tests/support/substrate_tools_pre_seam_436.py` | none | delete (card R3) |
| `substrate/tests/support/tool_bytes.py` | lines 36–81, 123–137 → `substrate/src/substrate/agents/testing/tool_arguments.py`; lines 84–120 deleted | rewrite (cards F1, R3): `positional`, `run_decoded`, `cancel_ctx`, `outcome`, `golden_tool_schema`, `assert_schema_matches_literal` are doubles both repositories use; `assert_tool_bytes_identical` serves only the retired oracles; the fixture path (line 33) becomes an argument |
| `substrate/tests/support/tools_pre_seam_435.py` | none | delete (card R3) |
| `substrate/tests/test_substrate_ui_boundary_contract.py` | `substrate/tests/test_public_api.py` | rewrite (card R7): asserts each public module's `__all__` against `docs/api.md` instead of 118 copied pairs |
| `substrate/tests/topologies/best_of_n/test_best_of_n.py` | `substrate/tests/agents/patterns/test_best_of_n.py` | rewrite (cards R1, D9): `best_of_n` is a pattern (ruling 1); line 21 imports `Candidate`, `Verdict` from the `coding_flow` example though `best_of_n` defines them |
| `substrate/tests/topologies/best_of_n/test_best_of_n_verified.py` | `…/applications/test_best_of_n_verified.py` | move: an application (ruling 2) |
| `substrate/tests/topologies/best_of_n/test_best_of_n_verified_declared_380.py` | lines 38–59 → `substrate/tests/agents/patterns/test_best_of_n_fragment.py`; lines 1–35, 62–85 → `…/applications/test_best_of_n_verified_declared.py` | rewrite (cards R1, R2): split; line 29 imports `_best_of_n_verified_ci` from `substrate.topologies`; line 73 reads `bundled.record_path`; the name map moves with the application |
| `substrate/tests/topologies/best_of_n/test_best_of_n_verified_failure_455.py` | `…/applications/test_best_of_n_verified_failure.py` | move |
| `substrate/tests/topologies/swebench_solver/test_bundled_swebench_repair.py` | `substrate/research/tests/swebench/test_swebench_repair_record.py` | rewrite (card R2): reads `BUNDLED` (lines 28–39) and a record path built from `src/` (lines 45–53) |
| `substrate/tests/topologies/swebench_solver/test_swebench_applier.py` | `substrate/research/tests/swebench/test_applier.py` | rewrite (card D7): `tempfile.mkdtemp()` (line 20) |
| `substrate/tests/topologies/swebench_solver/test_swebench_firewall_parser.py` | `substrate/research/tests/swebench/test_firewall_parser.py` | move |
| `substrate/tests/topologies/swebench_solver/test_swebench_localize.py` | `substrate/research/tests/swebench/test_localize.py` | move |
| `substrate/tests/topologies/swebench_solver/test_swebench_localize_elements.py` | `substrate/research/tests/swebench/test_localize_elements.py` | move |
| `substrate/tests/topologies/swebench_solver/test_swebench_repair.py` | `substrate/research/tests/swebench/test_repair.py` | rewrite (cards D7, D9): `mkdtemp` (line 33); `Verdict` from `coding_flow` (line 21) |
| `substrate/tests/topologies/swebench_solver/test_swebench_repair_declared_384.py` | `substrate/research/tests/swebench/test_repair_declared.py` | rewrite (card R2): `bundled.record_path` (line 57); name map moves with research |
| `substrate/tests/topologies/swebench_solver/test_swebench_repair_topology_dual_mode.py` | `substrate/research/tests/swebench/test_repair_dual_mode.py` | rewrite (card D7): `mkdtemp` (line 34) |
| `substrate/tests/topologies/swebench_solver/test_swebench_repro_base_validate.py` | `substrate/research/tests/swebench/test_reproduction_base_validate.py` | move |
| `substrate/tests/topologies/swebench_solver/test_swebench_reproduction.py` | `substrate/research/tests/swebench/test_reproduction.py` | move |
| `substrate/tests/topologies/swebench_solver/test_swebench_select.py` | `substrate/research/tests/swebench/test_select.py` | move |
| `substrate/tests/topologies/swebench_solver/test_swebench_select_docker.py` | `substrate/research/tests/swebench/test_select_docker.py` | move |
| `substrate/tests/topologies/swebench_solver/test_swebench_select_exec.py` | `substrate/research/tests/swebench/test_select_execution.py` | move |
| `substrate/tests/topologies/swebench_solver/test_swebench_select_regression.py` | `substrate/research/tests/swebench/test_select_regression.py` | move |
| `substrate/tests/topologies/swebench_solver/test_swebench_solver.py` | `substrate/research/tests/swebench/test_solver.py` | rewrite (card D7): `mkdtemp` (line 22) |
| `substrate/tests/topologies/test_adversarial_pair_topology.py` | `substrate/examples/tests/test_adversarial_pair.py` | move |
| `substrate/tests/topologies/test_applications_integration.py` | `…/applications/test_applications_together.py` | move: the three applications on one invocation; `DEFAULT_ROLES` from the `code_review` pattern (ruling 1) |
| `substrate/tests/topologies/test_bundled_app_factories_224b.py` | `…/applications/test_application_scripted_runs.py`, the `daily` case included (ruling 2 makes `daily` an application) | rewrite (cards R2, D8): loads applications through `bundled.BUNDLED` (lines 27, 34); `APPLICATION_NAMES` (line 22) lists `daily` with the applications, as ruling 2 does; line 59 accepts `MaxRoundsExhausted`, a kind no topology emits |
| `substrate/tests/topologies/test_bundled_topologies.py` | lines 24–27 → `substrate/tests/command_line/test_unknown_topology_module.py`, rewritten for `run --topology-module nonesuch` (ruling 8 removes `--topology NAME`); the `run` and replay cases → `substrate/examples/tests/test_examples_through_the_command_line.py`, by module path; the `topology list` and `demo replay` cases are deleted with their verbs (ruling 8) | rewrite (cards R2, D10): split; line 25 passes `/tmp/x_nonesuch` |
| `substrate/tests/topologies/test_code_evolution.py` | `substrate/examples/tests/test_code_evolution.py` | rewrite (card D7): `mkdtemp` (line 116) |
| `substrate/tests/topologies/test_code_evolution_declared_383.py` | `substrate/examples/tests/test_code_evolution_declared.py` | move |
| `substrate/tests/topologies/test_code_review_declared_379.py` | lines 1–61 → `substrate/tests/agents/patterns/test_code_review_declared.py`; lines 64–80 → `…/applications/test_fanout_review_declared.py` | rewrite (card R2): split; line 29 imports `_code_review`, `_fanout_review_ci` from `substrate.topologies`; records through `bundled.record_path` (lines 41, 68) |
| `substrate/tests/topologies/test_code_review_topology.py` | `substrate/tests/agents/patterns/test_code_review.py` | move: `code_review` is a pattern (ruling 1) |
| `substrate/tests/topologies/test_coding_flow.py` | `substrate/tests/agents/patterns/test_coding_flow.py` | move: `coding_flow` is a pattern (ruling 1) |
| `substrate/tests/topologies/test_coding_flow_declared_382.py` | `substrate/tests/agents/patterns/test_coding_flow_declared.py` | move: a pattern (ruling 1) |
| `substrate/tests/topologies/test_coding_gate_kills_its_group.py` | `substrate/tests/agents/patterns/test_coding_gate_kills_its_group.py` | move: the gate is the `coding_flow` pattern's (ruling 1) |
| `substrate/tests/topologies/test_conversation_declared_374.py` | `substrate/examples/tests/test_conversation_declared.py` | move |
| `substrate/tests/topologies/test_conversation_demos.py` | `substrate/examples/tests/test_conversation_demos.py` | move |
| `substrate/tests/topologies/test_conversation_topology.py` | `substrate/examples/tests/test_conversation_engine.py` | move |
| `substrate/tests/topologies/test_fanout_review.py` | `…/applications/test_fanout_review.py` | move |
| `substrate/tests/topologies/test_game_of_life_declared_377.py` | `substrate/examples/tests/test_game_of_life_declared.py` | move |
| `substrate/tests/topologies/test_game_of_life_topology.py` | `substrate/examples/tests/test_game_of_life.py` | move |
| `substrate/tests/topologies/test_instruments_grader.py` | `substrate/examples/tests/test_instruments_grader.py` | move |
| `substrate/tests/topologies/test_instruments_scoring.py` | `substrate/examples/tests/test_instruments_scoring.py` | move |
| `substrate/tests/topologies/test_natural_conversation_ablation.py` | `substrate/examples/tests/test_natural_conversation_ablation.py` | move |
| `substrate/tests/topologies/test_on_failure_rest_456.py` | lines 1–91 → `…/applications/test_research_sweep_failure.py`; lines 1–55, 94–131 → `substrate/tests/agents/patterns/test_coding_flow_drafter_failure.py` | rewrite (card R2): split; the draft's "drop research_sweep" would delete six tests (lines 57–91) of an application's failure output |
| `substrate/tests/topologies/test_pair_coding_topology.py` | `substrate/examples/tests/test_pair_coding_chunked.py` | move: the chunked demo, registered as `pair_coding_chunked` |
| `substrate/tests/topologies/test_realmodel_demos.py` | `substrate/examples/tests/test_real_model_demos.py` | move: line 34 then imports `plain_respond_to` from `substrate.agents.testing` |
| `substrate/tests/topologies/test_recursive_decomposition_declared_378.py` | `substrate/examples/tests/test_recursive_decomposition_declared.py` | move |
| `substrate/tests/topologies/test_recursive_decomposition_topology.py` | `substrate/examples/tests/test_recursive_decomposition.py` | move |
| `substrate/tests/topologies/test_reference.py` | lines 1–209 → `substrate/examples/tests/test_reference_topologies.py`; lines 212–247 → `substrate/tests/agents/models/test_command_line_and_ollama_responders.py` | rewrite (card R5): split; lines 212–247 test `CliResponder` and `OllamaResponder`, not a reference topology |
| `substrate/tests/topologies/test_research_sweep.py` | `…/applications/test_research_sweep.py` | move |
| `substrate/tests/topologies/test_research_sweep_declared_381.py` | `…/applications/test_research_sweep_declared.py` | rewrite (card R2): line 13 imports `_research_sweep_ci` from `substrate.topologies` |
| `substrate/tests/topologies/test_shipped_manifests_224.py` | `…/applications/test_shipped_manifests.py`; lines 84–91 → `substrate/examples/tests/test_examples_through_the_command_line.py` | rewrite (card R2): lines 84–91 check the examples registry; lines 75–81 pin `daily` as a manifest, as ruling 2 does |
| `substrate/tests/topologies/test_topology_pressure.py` | `substrate/examples/tests/test_examples_under_pressure.py` | rewrite (card R2): record paths from `src/substrate/topologies` (lines 30–34) |
| `substrate/tests/topologies/test_topology_replay.py` | `substrate/examples/tests/test_examples_replay.py` | move |
| `substrate/tests/topologies/tool_loop/test_agency.py` | `substrate/research/tests/assay/test_agency_score.py` | move: `score_agency` scores a trajectory for the assay (docstring lines 3–9), a research measure |
| `substrate/tests/topologies/tool_loop/test_background_commands_103.py` | lines 1–115, 161–205 → `substrate/tests/agents/tools/test_background_commands.py`; lines 1–47, 117–158 → `…/background_work/test_session_end_stops_tasks.py` | rewrite (card R5): split; only `test_6` builds a registry |
| `substrate/tests/topologies/tool_loop/test_background_notice_104.py` | `…/background_work/test_background_notice.py` | move |
| `substrate/tests/topologies/tool_loop/test_background_table_registry_446.py` | lines 142–149 → `substrate/tests/agents/tools/test_background_commands.py`; the rest → `…/background_work/test_task_table_owner.py` | rewrite (card R5): split; lines 142–149 build two suites and no registry |
| `substrate/tests/topologies/tool_loop/test_bash_cut_marker_295.py` | `substrate/tests/agents/tools/test_bash_cut_marker.py` | move |
| `substrate/tests/topologies/tool_loop/test_bash_deadline_101.py` | `substrate/tests/agents/tools/test_bash_deadline.py` | move |
| `substrate/tests/topologies/tool_loop/test_bash_env_strip_513.py` | `substrate/tests/agents/tools/test_bash_environment.py` | move |
| `substrate/tests/topologies/tool_loop/test_interpreter_home_177.py` | lines 30–35 → `substrate-ui/tests/daemon/test_python_home.py`; lines 38–40 → `substrate/tests/agents/tools/test_bash_environment.py`; lines 43–53 → `substrate/tests/agents/patterns/test_coding_gate_python_home.py` | rewrite (card R5): split three ways; `release_python_home` goes with `cli/interpreter.py` to substrate-ui (ruling 8) |
| `substrate/tests/topologies/tool_loop/test_realmodel_background_bash_103.py` | `…/background_work/test_background_bash_real_model.py` | move |
| `substrate/tests/topologies/tool_loop/test_realmodel_background_notice_104.py` | `…/background_work/test_background_notice_real_model.py` | move |
| `substrate/tests/topologies/tool_loop/test_realmodel_tool_comprehension.py` | `…/tools/test_substrate_tools_comprehension_real_model.py` | move: every test drives a harness tool |
| `substrate/tests/topologies/tool_loop/test_realmodel_tool_exec.py` | `…/session/test_sandboxed_tool_execution_real_model.py` | rewrite (card D4): lines 149–156 loop with a `pass` body; the check its comment describes never runs |
| `substrate/tests/topologies/tool_loop/test_realmodel_tool_network.py` | `…/session/test_sandboxed_tool_network_real_model.py` | move |
| `substrate/tests/topologies/tool_loop/test_realmodel_tool_read.py` | `…/session/test_sandboxed_tool_read_real_model.py` | move |
| `substrate/tests/topologies/tool_loop/test_realmodel_tool_spawn.py` | `…/session/test_sandboxed_tool_spawn_real_model.py` | move |
| `substrate/tests/topologies/tool_loop/test_realmodel_tool_write.py` | `…/session/test_sandboxed_tool_write_real_model.py` | move |
| `substrate/tests/topologies/tool_loop/test_substrate_tools_inspect_record_227.py` | `substrate/tests/agents/tools/test_inspect_record.py` | rewrite (cards R2, D11): ruling 19 and agent library A9 put `inspect_record` in `substrate/src/substrate/agents/tools/record_tools.py`, so its test is the agent library's, not orchestration's; the fixture is the `code_review` example record (lines 27–33), contrary to ruling 2 and to contract 7 (an agent-library test imports no example), so R2 gives it a record it writes with the kernel under `tmp_path`; it skips when the record is absent (31–32) or small (78–79) |
| `substrate/tests/topologies/tool_loop/test_substrate_tools_list_228.py` | `…/tools/test_list_tools.py` | move; lines 49–55 assert the program's applications, which ruling 2 says `list_topologies` lists |
| `substrate/tests/topologies/tool_loop/test_substrate_tools_run_topology_226.py` | `…/tools/test_run_topology.py` | move |
| `substrate/tests/topologies/tool_loop/test_tool_args_contract_437.py` | `substrate/tests/agents/tools/test_tool_schemas.py` | move |
| `substrate/tests/topologies/tool_loop/test_tool_args_delegate_434.py` | `…/delegation/test_delegate_arguments.py` | rewrite (card R3): drops the old-body comparison (lines 142–224) for pinned outcomes |
| `substrate/tests/topologies/tool_loop/test_tool_args_read_family_432.py` | `substrate/tests/agents/tools/test_read_tool_arguments.py` | rewrite (card R3): drops the inline old bodies (lines 47–190) for pinned outcomes |
| `substrate/tests/topologies/tool_loop/test_tool_args_rest_of_suite_433.py` | lines 435–547 → `substrate/tests/agents/tools/test_edit_and_write_arguments.py` (with 550–570); 573–654 → `…/test_fetch_and_calculator_arguments.py`; 657–802 → `…/test_bash_arguments.py`; 413–432, 805–853 → `…/test_argument_decode.py` | rewrite (cards R3, R5): split by tool family; the old bodies (lines 48–331) retire |
| `substrate/tests/topologies/tool_loop/test_tool_args_seam_431.py` | `substrate/tests/agents/tools/test_argument_decode.py` | rewrite (card R3): drops the old body (lines 35–53) |
| `substrate/tests/topologies/tool_loop/test_tool_args_skill_and_runs_435.py` | lines 114–164 → `…/skills/test_skill_arguments.py`; the rest → `…/session_runs/test_run_build_review_arguments.py` | rewrite (card R3): split; drops the comparison with `tools_pre_seam_435` |
| `substrate/tests/topologies/tool_loop/test_tool_args_substrate_tools_436.py` | `…/tools/test_substrate_tool_arguments.py` | rewrite (cards R3, R2): drops the comparison with `substrate_tools_pre_seam_436`; the `code_review` record (lines 303–358) becomes its own |
| `substrate/tests/topologies/tool_loop/test_tool_count_args_097.py` | lines 38–43 → `substrate/tests/agents/tools/test_argument_decode.py`; 46–57, 60–85, 123–133 → `…/tools/test_count_arguments.py`; 88–108 → `substrate/tests/agents/models/test_ollama_request.py`; 111–120 → `substrate/tests/record/test_read_first_envelope.py` | rewrite (card R5): split four ways by subject |
| `substrate/tests/topologies/tool_loop/test_tool_loop_declared_387.py` | `substrate/tests/agents/tool_loop/test_tool_loop_declared.py` | rewrite (card R2): lines 65–75 pin the `_tool_factory` borrow and are deleted; line 81 reads `bundled.record_path("tool_loop")` |
| `substrate/tests/topologies/tool_loop/test_tool_loop_topology.py` | lines 1–394 → `substrate/tests/agents/tool_loop/test_tool_loop.py`; 397–483 → `substrate/tests/agents/tools/test_file_tools.py`; 486–561 → `substrate/tests/agents/tool_loop/test_parse_tool_call.py`; 564–701 → `substrate/tests/agents/tool_loop/test_tool_output_caps.py` | rewrite (card R5): split; line 235 imports `score_agency`, research (contradiction C4) |
| `substrate/tests/topologies/tool_loop/test_tool_outputs_sent_once_290.py` | `…/prompts/test_tool_outputs_sent_once.py` | move: asserts on `PromptComposed` text (lines 78–83) |
| `substrate/tests/topologies/tool_loop/test_tool_progress.py` | `substrate/tests/agents/tool_loop/test_tool_progress.py` | move |
| `substrate/tests/topologies/tool_loop/test_toolcontext_expand_438.py` | `substrate/tests/agents/tool_loop/test_tool_context.py` | move |
| `substrate/tests/topologies/tool_loop/test_walking_tools_bounded_107.py` | `substrate/tests/agents/tools/test_walking_tools_bounded.py` | rewrite (card D12): line 22 walks the real filesystem from `/` |

Rows: 157 for 157 paths: 95 move, 55 rewrite (17 of them split a test file), 7 delete. 93 rows send all or part of a file to substrate-ui, 81 of them wholly.

## 3. The checks

Each runs from the worktree root and prints nothing, or exits 0, when the target holds.

1. **Every path has one row.**
   ```sh
   P=substrate-ui/process/planning/2026-12-10-master-refactor
   comm -3 <(sort $P/coverage/reading/part-substrate-tests-2.txt) \
     <(awk '/^## 2\./{f=1} /^## 3\./{f=0} f' $P/layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-2.md \
       | grep -oE '^\| `substrate/tests/[^`]+`' | sed 's/^| `//; s/`$//' | sort)
   ```
2. **No upward import from a lower home.**
   ```sh
   grep -rnE "^\s*(from|import) (substrate\.(topologies|session)|examples|research|orchestration)" \
     substrate/tests/agents substrate/src/substrate/agents/testing/
   grep -rnE "^\s*(from|import) (research|orchestration|substrate\.session)" substrate/examples/tests
   grep -rnE "^\s*(from|import) (orchestration|substrate\.session)" substrate/research/tests
   ```
3. **No test imports another test module.** `grep -rnE "^\s*(from|import) (tests\.[a-z_.]+\.)?test_[a-z0-9_]+" substrate/tests substrate/examples/tests substrate/research/tests substrate-ui/tests/orchestration`. The bare form (`from test_changes_reach_next_prompt_300 import`, `session/test_handoff_control_334.py:22`) is caught, as in part 1's check 3.
4. **substrate-ui's tests use no example and no private substrate name** (ruling 2; contract 7).
   ```sh
   grep -rnE "record_path\(|topologies/[a-z_]+/records|from substrate import topologies|BUNDLED" \
     substrate-ui/tests/orchestration
   grep -rnE "from substrate[a-z_.]* import [^#]*\b_[a-z]|\._(usage|request|achat|call)\(|substrate\.models\.models" \
     substrate-ui/tests/orchestration
   ```
5. **No temporary folder outside `tmp_path`.** `grep -rnE "tempfile\.mkdtemp|/tmp/x_" substrate/tests substrate/examples/tests substrate/research/tests substrate-ui/tests/orchestration`
6. **No check that checks nothing.** `grep -rnE "^\s+assert_sequence$|== PromptFragment\.__name__$|^\s+pass$" substrate-ui/tests/orchestration substrate/tests/agents` prints nothing, and `python -c "from pathlib import Path; import orchestration.session as s; assert Path(s.__file__).parent.is_dir()"` holds for the folder `test_trigger_names.py` globs (it asserts `is_dir()` itself after card D1).
7. **Size, width, names.** For `substrate/tests/agents substrate/examples/tests substrate/research/tests substrate-ui/tests/orchestration`: `find … -name '*.py' | xargs wc -l | awk '$1>500 && $2!="total"'`, `awk 'length>100{print FILENAME":"FNR}'` over the same files, and `find … -name '*.py' | grep -E '_(k)?[0-9]+[a-z]?\.py$|realmodel|/(cli|e2e|ci)[_/.]|_(cli|e2e|ci)[_.]'` all print nothing.
8. **Nothing lost.** Before the first card and after the last: `uv run pytest --collect-only -q` in substrate plus `pytest --collect-only -q tests/orchestration tests/daemon` in substrate-ui. The total after equals the total before, less the tests each card names as deleted (D2 one, D5 one, R2 two borrow pins, F2 one duplicate) and the parametrized byte-comparison ids R3 replaces with pinned cases, plus the tests D1–D12 add; each card lists its ids.

## 4. What this layer needs from other layers

- **Building blocks.** `substrate.testing` with `normalize` and `pin_frames` (card 1-P3) before `test_settings_change` moves. A written public API (`docs/api.md`) before R7. `run --topology-module` (ruling 8), by which examples run. A home for `read_first_envelope` in the public API (`test_tool_count_args_097.py` line 113).
- **Agent library.** The `substrate/src/substrate/agents/testing/` package (`__init__.py`, `responders.py`, `tool_arguments.py`) as public modules (F1). Public names for what tests in substrate-ui reach today by private path: `ToolStreamEvent` (`test_respond_streaming_frames.py:17`), a usage builder for `OllamaResponder._usage` (lines 99, 246), a request hook for `_achat`/`_request` (`test_realmodel_session_compaction.py:84–112`), `named_to_positional` (`test_review_331.py:232`), the six tool bodies `_sandbox.py` wraps (lines 57–74), `schema_for` (`test_tool_args_skill_and_runs_435.py:31`, `…_436.py:43`). `ToolCall`, `ToolResult`, `FinalAnswer` and the `tool_loop` committed record at their new path (R2). `Candidate`, `Verdict` exported from the `best_of_n` pattern (D9). A ruling on where `agency.py` goes (C4).
- **Orchestration.** The package with `session`, `registry`, `prompts`, `bundles`, `skills`, `workspace`, `session_runs`, `delegation`, `applications`, `background_work`, `tools`, `drivers` (the test folders are named for these modules: orchestration section 1's `session/`, `session_runs/`, `background_work.py`, `tools/`); committed ci_mode records for the session and for `fanout_review` and `best_of_n_verified` beside their code, with a public way to find them; the golden name maps for 379, 380 and 389 and the `heads/` folder moved with them; the conftest's `SUBSTRATE_HOME` and `no_escape_guard` (card 1-P2), which `test_boot_scan_restart`, `test_name_collision` and the four sandboxed real-model files use.

## 5. The cards

Cards are cited across the layer as `2-F1` … `2-M2`; part 1's as `1-P1` … `1-M6`. Stages: D1–D8, D10, D12, F2 (in place, under `tests/session/` until M2), R3, R4 and the substrate-only halves of R5 in stage 2; R7 in stage 3, after the public API card; F1, R1, D9, M1 and the agent-library and pattern halves of R2 and R5 in stage 4; D11, R6, M2 and the orchestration halves of R2 and R5 in stage 5.

Order: shared test data first (fields before functions), then each defect's failing test, then rewrites that cut a test off a higher layer or a retired copy, then moves. Every card is graded by checks 1–8 and the gates named on it.

**F1. `substrate/src/substrate/agents/testing/` (stage 4, after the agent-library package exists; `src/substrate/agents/` does not exist today).** Fields first: `joined_prompt` (`frozen_model_calls.py:15–18`) and the tool-schema fixture path, which `tool_bytes.py:33` hard-codes, become the module's data; then `plain_respond_to`, `arespond_respond_to`, `channel_respond_to`, `positional`, `run_decoded`, `cancel_ctx`, `outcome`, `golden_tool_schema(fixture, name)`, `assert_schema_matches_literal`. Delete `scripted_respond_to.py` and `call_responder*` once part 1's `test_model_request_395.py` and `test_respond_to_adapters_396.py` are confirmed by a full read not to need them; if they do, those two lines stay and the card says so. Gate: check 8 with no count change; every caller's import changes in the same commit.

**F2. `orchestration/support/registry_build.py`.** Stage 2, before the session tests leave substrate: the support module lands first at `substrate/tests/support/registry_build.py`, beside the five tests that use it, and moves with them to `substrate-ui/tests/orchestration/support/registry_build.py`. One deterministic factory and one turn helper replace five copies: `test_turn_failure_state_101.py:41–69`, `test_session_registry_consolidated_099.py:40–78`, `test_session_continued_347.py:28–77`, `test_turn_lock_timeout_356.py:27–65`, and the import at `test_session_turn_numbering.py:20`. Delete `test_session_registry_consolidated_099.py:140–156`, the copy of `test_session_registry_lazy_turn_index.py:15–40`. Gate: check 3; the five files' assertions unchanged.

**D1. The raw-kind-literal check reads a folder that exists.** `test_trigger_names_264.py:30` points at `src/substrate/topologies/session`; the session package is `src/substrate/session` (31 modules). Failing test first: assert `_PACKAGE.is_dir()` and that the glob finds more than 20 files; it fails today. Fix: point at the session package. A hit list may follow; each hit is fixed in the product module or the card records why the literal stays.

**D2. A vocabulary test that compares a name with itself.** `test_session_prompt_vocabulary_v02.py:85–92` asserts `PromptFragment.__name__ == PromptFragment.__name__`. Replace with the check its docstring names: each kind constant in `vocabulary.py` equals its Struct's `__name__`.

**D3. The session record pin that skips and asserts nothing.** `test_session_topology_bundled.py:111` is a bare `assert_sequence`; lines 67–71 and 89–93 skip when the committed record is missing. Failing test: the pin fails when the record is absent; line 111 becomes an `assert_sequence` over the head of the record.

**D4. The sandbox write check with a `pass` body.** `test_realmodel_tool_exec.py:149–156` loops over results and does nothing. Assert that no bash result with `exit == 0` and empty stderr ran the escape command.

**D5. A test that reads source text.** `test_session_shapes_both_read_260.py:92–95` counts `turn_replies(` in `delegate.py`. Delete it; the behaviour it guards is the delegation tests' (standing and fan-out replies).

**D6. A sandbox helper that never patches.** `_sandbox.py:298–320`: `importlib.import_module("substrate_ui.server")` names no module, the `except ModuleNotFoundError` always runs, and no test calls it. Delete it; delegation tests take a registry `base` under `tmp_path` instead (`test_realmodel_tool_spawn.py:130` already does).

**D7. Temporary folders outside `tmp_path`.** `tempfile.mkdtemp()` in `test_swebench_applier.py:20`, `test_swebench_repair.py:33`, `test_swebench_repair_topology_dual_mode.py:34`, `test_swebench_solver.py:22`, `test_code_evolution.py:116`. Each fixture takes `tmp_path`. Gate: check 5.

**D8. An application test that accepts a kind nothing emits.** `test_bundled_app_factories_224b.py:59` accepts `MaxRoundsExhausted`; `best_of_n` emits `Exhausted` (`test_best_of_n.py:25`). Assert `Solved` or `Exhausted`.

**D9. Tests that import the pattern's types through another pattern.** `test_best_of_n.py:21` and `test_swebench_repair.py:21` take `Candidate`, `Verdict` from `coding_flow`, a separate pattern (ruling 1 gives `best_of_n` a `Verdict` of its own); `test_best_of_n_verified_failure_455.py:18` shows `best_of_n` exports them. Import from the pattern. Gate: check 2.

**D10. A CLI test that names `/tmp`.** `test_bundled_topologies.py:25` passes `--root /tmp/x_nonesuch`. Use `tmp_path`.

**D11. A tool test that skips on its own fixture.** `test_substrate_tools_inspect_record_227.py:31–32, 78–79` skip when the record is missing or too small to page. With its own record (R2) the record has enough events by construction; the skips become asserts.

**D12. A walk of the real filesystem.** `test_walking_tools_bounded_107.py:22` globs `**/*` from `/`; time and result depend on the host. Build a tree of more than `_MAX_GLOB_HITS` files under `tmp_path` instead.

**R1. Patterns tests (ruling 1).** `test_best_of_n.py`, lines 38–59 of `test_best_of_n_verified_declared_380.py`, the `code_review` and `coding_flow` files (`test_code_review_topology.py`, `test_code_review_declared_379.py` lines 1–61, `test_coding_flow.py`, `test_coding_flow_declared_382.py`, `test_coding_gate_kills_its_group.py`, the coding-flow half of `test_on_failure_rest_456.py`, lines 43–53 of `test_interpreter_home_177.py`) move to `substrate/tests/agents/patterns/` after the agent-library card that moves the patterns to `substrate/src/substrate/agents/patterns/`. Specs and gates: the patterns' own assertions; check 2.

**R2. Records and registries a test reaches by an old route.** Each test that reads `bundled.record_path`, `BUNDLED[...]`, a private `substrate.topologies._…_ci` factory or a path under `src/` reads its record through the owning layer's public way: the session and two applications from orchestration (`test_session_declared_389`, `test_session_topology_bundled`, `test_best_of_n_verified_declared_380`, `test_code_review_declared_379` lines 64–80, `test_research_sweep_declared_381`, `test_bundled_app_factories_224b`, `test_shipped_manifests_224`, `test_on_failure_rest_456` lines 57–91), `tool_loop` from the agent library (`test_tool_loop_declared_387`, `test_turn_state_advance`, `test_session_record_turns`), swebench from research (`test_bundled_swebench_repair`, `test_swebench_repair_declared_384`), examples from `examples/` (`test_topology_pressure`, `test_bundled_topologies`); the `code_review` pattern from the agent library (`test_code_review_declared_379` lines 1–61). `test_session_record_turns` drops the `daily` record (line 52). `test_substrate_tools_inspect_record_227` and `test_tool_args_substrate_tools_436` write a record from a small topology of their own. The two borrow pins (`test_session_declared_389.py:131–140`, `test_tool_loop_declared_387.py:65–75`) are deleted when the session stops importing `_tool_factory`. Held by: each test's own assertions run on the new record; the name maps compare zero divergences as before.

**R3. Retired migration oracles, all six at once.** Sprints 431–436 moved tool bodies to typed argument Structs; six test files prove it by comparing each body with a frozen copy of the old one (three copies in `support/`, three inline: `test_tool_args_seam_431.py:35–53`, `test_tool_args_read_family_432.py:47–190`, `test_tool_args_rest_of_suite_433.py:48–331`). The earlier draft retired only the three in `support/`. Rewrite: run the comparison once at the card's start, write each case's outcome as a literal in the test table, delete every old body and `assert_tool_bytes_identical`. Spec: the cases as tabled today, now with expected values; `tests/fixtures/tool_schemas_437.json` keeps the schemas. Gate: check 8, where every deleted parametrized id maps to one pinned id.

**R4. Shipped prompt paths.** `test_prompt_fragment_role.py:42–44` reads the shipped prompts folder from the roles module, not from three parents above the test.

**R5. Splits by subject.** The 17 split test files in section 2, each a move of whole test functions with their helpers copied, never a change to an assertion: `test_render_ollama_context_lookup`, `test_system_channel_272`, `test_reference`, `test_background_commands_103`, `test_background_table_registry_446`, `test_interpreter_home_177`, `test_tool_count_args_097`, `test_tool_loop_topology`, `test_tool_args_rest_of_suite_433`, and the splits under R1–R3. Gate: check 8 with no count change; `git diff --color-moved` shows only moved lines and imports.

**R6. Private agent-library names out of substrate-ui's tests.** After the agent-library card that publishes them (section 4), `test_respond_streaming_frames`, `test_realmodel_session_compaction`, `test_review_331`, `support/_sandbox.py`, `test_tool_args_skill_and_runs_435`, `test_tool_args_substrate_tools_436` import public names. Gate: check 4.

**R7. The public API test replaces the copied contract.** Delete `substrate_ui_boundary_names.py` and write `test_public_api.py` asserting each public module's `__all__` equals the list in `docs/api.md`. Follows the building-blocks public-API card; until then the old contract stays.

**M1. Moves inside substrate.** The agent-library files (`tools/`, `tool_loop/`, `models/`) after the agent-library package move; examples after the demos leave the package; research after `swebench_solver` and `agency.py` move. Pure moves; check 7 and 8.

**M2. Moves across the repository line.** (Done in sprints 198, 201 and 206; checked 2026-12-13.) The 93 rows sending all or part of a file to `substrate-ui/tests/` after the orchestration package's first card moves `session/`, in the folders of section 1, with `session_build.py`, `sandbox.py`, `text.py`, `three_turns.json`, `settings_change.frames.json`, `heads/` and the three name maps. Gate: check 4 in substrate-ui, check 2 in substrate, check 8 across both.

**2-N1. Every name in substrate's tests is a full word (rename; stage 6, after building blocks B20 and agent library A27; added 2026-12-13).** `python3 scripts/check_names.py --count substrate/tests` prints the names `names.json` allows under `substrate/tests` (the tests of the packages renamed by B20 and A27 follow their subject). The suite collects the same test ids; the entries leave `scripts/baselines/entries/substrate-tests-2-N1.json`. Gate: `check_names.py` names no file under `substrate/tests`.

## 6. Contradictions with the master plan and the earlier draft

**With the master plan's rulings.**

- **C1, C2, C3, C5: settled by rulings 2 and 8**, which this plan's earlier text argued against. Examples run by `--topology-module`; `topology list` and `demo` go (ruling 8). `daily` is one of the five applications (ruling 2). `list_topologies` lists the program's applications (ruling 2). `cli/interpreter.py` goes to substrate-ui (ruling 8). The rows for `test_bundled_topologies.py`, `test_bundled_app_factories_224b.py`, `test_shipped_manifests_224.py`, `test_substrate_tools_list_228.py` and `test_interpreter_home_177.py` follow them.
- **C4. Answered by agent library A23.** `test_tool_loop_topology.py:235, 293` calls `score_agency`, whose module `substrate/src/substrate/topologies/tool_loop/agency.py` scores trajectories for the assay (`test_agency.py:3–9`). Agent library A23 moves it to `research/assay/agency.py` with `test_agency.py`, and `test_tool_loop_topology.py` drops its agency import; lines 235 and 293 assert on `bash` exit codes directly, so contract 7 holds for `substrate/tests/agents/`.
- **Contract 7, "nothing imports a name starting `_`".** Six files that move to substrate-ui reach private agent-library names today (section 4). Ruling 11 settles the fault seams; R6 depends on the agent library publishing the rest, and until then check 4 has a baseline that only shrinks.

**With the earlier draft (`PLAN-2026-12-10-master-refactor-substrate-tests.md`).**

- Line 309 sends `test_best_of_n.py` to `examples/tests/`; ruling 1 makes `best_of_n` a pattern.
- Lines 248–250 send the three context-window tests to `prompts/`; ruling 4 makes the resolver orchestration's `drivers/`, and lines 67–115 of the lookup test are the adapter's.
- Line 348 has `test_on_failure_rest_456` "drop `applications.research_sweep`", deleting six failure tests of an application (lines 57–91); this plan splits it.
- Line 359 sends `test_agency.py` to the tool loop; it tests an assay scorer.
- Line 360 sends all of `test_background_commands_103.py` to orchestration; 9 of its 10 tests call tool bodies with no registry.
- Lines 382, 380, 381 keep the inline old-body oracles of 431–433 while T13 (line 455) deletes the three in `support/`; the six are one class (R3).
- Line 455 says `manifest_field.py` has no importer, which holds; it misses that `scripted_respond_to.py` has none either.
- Lines 237, 243, 247 and others map by "sessions are orchestration" without reading: `test_prompt_fragment_bundle` tests prompt sources, `test_tool_outputs_sent_once_290` tests prompt text, `test_reference.py:212–247`, `test_system_channel_272.py:130–151` and `test_tool_count_args_097.py:88–120` test adapters and the record.
- The draft names no defect in this part's files; the full read found twelve (D1–D12).
