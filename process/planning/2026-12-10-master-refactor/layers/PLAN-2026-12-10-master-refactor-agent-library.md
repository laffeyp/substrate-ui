# PLAN — the master refactor: the agent library (part 1)

*2026-12-10. Layer 2 of `PLAN-2026-12-10-master-refactor.md`, whose section 6 rulings bind this
plan. Replaces the earlier draft, which read `substrate_tools.py:346–615` by signature only.*

**Read in full: 12 of 12 files** of `../coverage/reading/part-agent-library-1.txt`, each with `Read` and no
offset or limit. Also read in full: the master plan and the earlier draft of this file. Caller facts
below come from a grep of `substrate/src`, `substrate/tests` and `substrate-ui` (the copies under
`substrate-ui/build/` and `harness/fixtures/code/` are ignored as non-source).

## What the layer is

The agent library is what any model-driven topology uses: one model call as a value, the adapters
that make that call, the tools a model acts with, and the tool loop with its Event kinds. It knows
nothing of sessions, a daemon, applications, MCP or the program's views.

Four things in these files are not the agent library and leave it:

- **Orchestration's tools.** `run_topology`, `run_topology_poll` (call the daemon through
  `DaemonClient`, `substrate_tools.py:66–83`), `list_records` (reads the sessions folder layout
  `<sid>/manifest.json`, `:727–781`), `list_sessions` (reads `SessionRegistry` and
  `SessionStatus`, `:835`), `list_applications` (the application catalog, `:808–823`) and
  `list_topologies` (the bundled table, `:803`). The names `delegate`, `run`, `review`, `build`
  (`tools.py:73–77`) go with them.
- **Orchestration's vocabulary.** `DriverFamily` and `DriverParamKey` (`models/__init__.py:42–74`)
  are the daemon's dispatch keys and the session registry's validator keys, by their own
  docstrings (ruling 4). `SUBSTRATE_MCP_SERVER` and `calls_substrate_mcp`
  (`harness_streams.py:73–88`) name the MCP channel.
- **Research.** `agency.py` scores trajectories for the assay; only `test_agency.py` and
  `test_tool_loop_topology.py` import it.
- **The demo.** `CALCULATOR`, `_add`, `_mul` (`tools.py:290–296, 867–870`), the scripted and
  calculator policies (`tool_loop/__init__.py:329–345`) and the walkthrough default
  `OllamaResponder("llama3.2:1b")` (`:556–558`) are the tool loop's example, not its library.

## 1. The target

Root `substrate/src/substrate/agents/`. "May import": **kernel** = `substrate.kernel` public names;
**blocks** = kernel plus `substrate.views`, `substrate.termination`, `substrate.record_views`. No module
imports `substrate.session`, `substrate.cli`, `substrate.language`, `substrate.topologies`, the
examples, the research, or substrate-ui. Lines are estimates at 100 columns from today's code.

| Path (under `agents/`) | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `__init__.py` | the public API | which names are public | none | modules below | ~90 |
| `model_call.py` | `ModelRequest`, `ModelResponse`, `ModelUsage`, `Responder`, `joined_prompt`, `ProviderStatusError` (new, card A15) | the shape of one call and of its typed provider failure; how system text reaches a responder with no system channel | none | msgspec | ~140 |
| `token_count.py` | a prompt's token count, with `tokenizers/` (ruling 3; building blocks card B6) | the per-model factor (`language/token_count.py:27`, `CLAUDE_FACTOR`) | none | stdlib, the tokenizer | ~45 |
| `model_capabilities.py` | `ToolCallingResponder`, `StreamingResponder`, `CommandMetadata`, `ModelIntrospection`, `VisionCapable`, `IntrospectionUnavailable` (today `DriverIntrospectionUnavailable`, `models.py:67`), `ContextLengthUnknown` (today `ContextTokensUnknown`, `models.py:77`) | how a caller tells adapters apart without attribute probes | none | `model_call` | ~100 |
| `deterministic_responder.py` | `DeterministicResponder` | the seeded canned answer and its word-count usage | `_seed`, `_menu` | `model_call` | ~55 |
| `ensemble_responder.py` | `EnsembleResponder` | round-robin routing | `_counter` | `model_call` | ~45 |
| `rate_limit.py` | `ProviderQuota`, `OllamaQuota`, `SemaphorePool`, `RateLimitedResponder`, `ProviderRateLimited` | per-model concurrency cap and 429/503 retry | the pool's semaphores | `model_call` | ~180 |
| `ollama/connection.py` | an Ollama endpoint: `ollama_base_url`, `is_ollama_cloud_model`, the retrying POST, the streaming POST, the `/api/show` read | the HTTP shape; retry with backoff on connection errors and on 5xx other than 503; `ProviderStatusError` raised at once on 429 and 503, which `rate_limit.py` alone retries (A12, A15); body kept on error | none | `model_call`, httpx (lazy) | ~220 |
| `ollama/responder.py` | `OllamaResponder`, `ToolStreamEvent`, `ollama_think_field` | the options a real model needs; how reply, thinking and usage are read | the configuration fields | `ollama/connection`, `model_call` | ~320 |
| `ollama/introspection.py` | context length and vision from `/api/show` | where `model_info` holds them | none | `ollama/connection`, `model_capabilities` | ~70 |
| `command_line/responder.py` | `CommandLineResponder` | spawn, feed on standard input, cancel, read | command, folder, flags, environment, stream format | `model_call`, `command_line/stream_parsers` | ~300 |
| `command_line/stream_parsers.py` | `Stream*` items, the three parsers, `parser_for`, `HarnessStreamError` | each harness's JSON-lines format | each parser's cursor | stdlib | ~320 |
| `tools/tool.py` | `Tool`, `ToolContext`, `ToolCancelled`, `positive_integer`, `as_boolean`, the library tools' names and `LIBRARY_TOOL_NAMES` | what a tool is to the loop, and the name each library tool carries on the record | none | msgspec | ~160 |
| `tools/tool_arguments.py` | `arguments_schema`, `decode_arguments`, `named_to_positional`, `required_parameters`, `parse_tool_call`, `ollama_tools`, `describe_suite`, `ARGUMENT_ERROR_KEY` | how a named or JSON-in-text call becomes the recorded list and the body's input | none | `tools/tool`, msgspec | ~240 |
| `tools/file_tools.py` | `read_file`, `list_dir`, `glob`, `grep`, `edit_file`, `write_file` and Structs | root-relative paths, read window, hit caps, unique-or-error edit | none | `tools/tool` | ~360 |
| `tools/image_tools.py` | `read_image`, `fetch_url_image` | probe, downscale to 1,568 px, store as blob | none | `tools/tool`, kernel `BlobStore` | ~150 |
| `tools/web_tools.py` | `web_fetch` | scheme check, 48,000-byte cap | none | `tools/tool` | ~45 |
| `tools/shell_tool.py` | `bash`, `bash_output`, `bash_stop`, `bash_tasks` | deadline, move-to-background, output caps, progress lines | none | `tools/tool`, `tools/background_tasks` | ~270 |
| `tools/background_tasks.py` | `Task`, `TaskStatus`, `TaskTable`, `read_since` | status read from processes; ownership; output cap | the table's tasks, monitor thread | stdlib | ~290 |
| `tools/record_tools.py` | `inspect_record`, its Struct, schema, filters, signed cursor, `_records_near` | progressive disclosure, token cap, cursor | none (the key is a parameter) | `tools/tool`, `token_count`, blocks | ~430; A22 adds code, so a split of the cursor into `tools/record_cursor.py` is the fallback if it passes 480 |
| `tools/suite.py` | `file_and_shell_suite` | which tools a rooted suite holds and how each binds root, owner, table | none | `tools/*` | ~120 |
| `tool_loop/events.py` | `ToolCall`, `ToolResult`, `FinalAnswer`, `ToolProgress`, `ToolCallOrigin`, `INJECTED_EVENT_KINDS`, kind-name constants | the fields a tool step puts on the record | none | msgspec | ~90 |
| `tool_loop/model_step.py` | `model_step(responder, tools, task)` | prompt from results, native versus text calling, verify re-prompt, stuck bail-out | none | `tool_loop/events`, `tools/tool_arguments`, `model_call`, `model_capabilities` | ~190 |
| `tool_loop/tool_runner.py` | `tool_runner(tools)`, `build_tool_context`, `emit_tool_progress` | refusals, repeated-write guard, worker thread and cancel hooks, result cap and read pagination | `previous_write`, one per run | `tool_loop/events`, `tools/*`, kernel | ~240 |
| `tool_loop/topology.py` | `tool_loop_topology`, `_Vocab` names | triggers, step budget, wrap-up, results View | none | `tool_loop/*`, blocks | ~140 |
| `patterns/__init__.py` | the patterns' public names | which pattern names are public | none | `patterns/*` | ~20 |
| `patterns/best_of_n/__init__.py` | `best_of_n_fragment`, the draft-judge loop (today `topologies/best_of_n/__init__.py`, 272 lines) | round budget, one judge per round through `Join` | none | `patterns/best_of_n/contracts`, `model_call`, blocks, `substrate.joins` | ~240 (E4 deletes `seeder_factory`, `select_first_judge_factory`, `:60–92`) |
| `patterns/best_of_n/contracts.py` | `Candidate`, `Draft`, `Verdict`, `Solved`, `Exhausted` (today `topologies/best_of_n/contracts.py`, 64 lines) | the loop's own Verdict (ruling 1; callers stop taking it from `coding_flow`) | none | msgspec | ~65 |
| `patterns/code_review.py` | `code_review_topology`, `DEFAULT_ROLES` (today `topologies/code_review/__init__.py`, 234 lines; its `records/` go with the example or application, not here) | reviewer fan-out and fan-in join | none | `model_call`, blocks, `substrate.joins`, `substrate.predicates` | ~235 |
| `patterns/coding_flow/__init__.py` | the coding flow (today 232 lines) | drafters, gate, best-of-n wiring | none | `patterns/best_of_n`, `patterns/coding_flow/*`, `model_call`, `substrate.failure` (after building blocks B3), blocks | ~230 |
| `patterns/coding_flow/gate.py` | `run_gate`, `parse_artifacts`, `sanitize_candidate_artifacts` (today 216 lines) | how a candidate is written to a scratch folder and tested; `environment` is a parameter (building blocks E2 removes the `cli.interpreter` import at `:135`) | a temporary folder per call | stdlib, msgspec | ~215 |
| `patterns/coding_flow/task.py` | `CodingTask`, `kvstore_task` (today 175 lines) | the task text and its hidden tests | none | msgspec | ~175 |
| `testing/__init__.py` | the public test doubles: re-exports of the two modules below | which doubles are public to both repositories | none | `testing/*` | ~20 |
| `testing/responders.py` | `plain_respond_to`, `arespond_respond_to`, `channel_respond_to` (today `tests/support/plain_respond_to.py`, `async_respond_to.py`; `joined_prompt` comes from `model_call`, not the test copy at `frozen_model_calls.py:15–18`) | how a scripted responder answers `respond(ModelRequest)` and meters a word-count `ModelUsage` | none | `model_call` | ~90 |
| `testing/tool_arguments.py` | `positional`, `run_decoded`, `cancel_ctx`, `outcome`, `golden_tool_schema(fixture, name)`, `assert_schema_matches_literal` (today `tests/support/tool_bytes.py:36–81, 123–137`) | how a recorded positional list is decoded and run against a tool; the schema fixture path is an argument | none | `tools/*`, msgspec | ~100 |

36 modules: 35 with a noun and a decision, plus the package `__init__`. Paths in the table are relative to `substrate/src/substrate/agents/`; as module paths, `ollama/` is `substrate/agents/ollama/`. `patterns/` and
`testing/` are fed by no file in this part's reading list. Building blocks card E5 fills
`patterns/` (master ruling 1; its mapping rows for `topologies/best_of_n/`, `code_review/`,
`coding_flow/`), after A2 creates the package. Substrate tests part 2 card F1 fills `testing/` in
stage 4 from `tests/support/`. The test doubles are one package, `src/substrate/agents/testing/`, not a
`testing.py` module; part 2's target table, mapping rows, check 2 and F1 all name the package. Checks 1–9
cover both folders as part of `src/substrate/agents`.

Outside `agents/`, these files feed: `examples/tool_loop/calculator.py` (~80),
`research/assay/agency.py` (~200), `substrate-ui/orchestration/tools/` (the six tools, ~440 over
two modules the orchestration plan names), `orchestration/drivers/` (the two enums), the MCP
channel module (the server name and its test), and `substrate.record_views.summary` (two record
projections, card A9: `run_name`, today `_extract_application_name`, and `terminal_output`; a row
in the building-blocks target table, since building blocks B14 splits `record.py` into
`record_views/` and leaves no `substrate.record`).

## 2. The mapping

| Path | Where its contents go | Action and reason |
|---|---|---|
| `substrate/src/substrate/models/__init__.py` | re-exports (`:15–39`) to `agents/__init__.py`; `DriverFamily` (`:42–50`), `DriverParamKey` (`:53–74`) to `orchestration/drivers/` | Rewrite as `agents/__init__.py`; move the enums (ruling 4). |
| `substrate/src/substrate/models/ensemble.py` | `EnsembleResponder` (`:42–69`) to `agents/ensemble_responder.py` | Move; docstring `:3–33` cut to what the code does. |
| `substrate/src/substrate/models/harness_streams.py` | `Stream*`, `HarnessStreamError`, parsers, `parser_for`, format constants (`:25–71, 91–345`) to `agents/command_line/stream_parsers.py`; `SUBSTRATE_MCP_SERVER`, `calls_substrate_mcp` (`:73–88`) to orchestration's MCP channel module | Move and split. The parsers read an adapter's output; the server name is the MCP channel's. |
| `substrate/src/substrate/models/models.py` | `Responder`, `ModelRequest/Response/Usage` re-exports and `joined_prompt` (`:41–46, 1063–1066`) to `model_call.py`; exceptions and four Protocols (`:67–195`) to `model_capabilities.py`; `DeterministicResponder` (`:198–242`) to `deterministic_responder.py`; `is_ollama_cloud_model`, `ollama_base_url` (`:260–276`), `_chat`, `_achat`, `astream_chat` (`:465–600`) to `ollama/connection.py`; `ToolStreamEvent`, `ollama_think_field`, `OllamaResponder` less the above (`:279–464, 602–687`) to `ollama/responder.py`; `context_tokens`, `vision_capable` (`:689–766`) to `ollama/introspection.py`; `CliResponder` (`:769–1060`) to `command_line/responder.py` | Move (A4), then rewrites A12–A14, defects A15, A16. |
| `substrate/src/substrate/models/rate_limit.py` | whole file to `agents/rate_limit.py` | Move; the string-matched retry is defect A15. |
| `substrate/src/substrate/tools/__init__.py` | nothing | Delete, in stage 5 with A25's last deletion, not in stage 4. A6 (stage 4) rewrites it to export only the orchestration names still in `tools/tools.py` (`:21, 26–31, 36–38`) and drops the library names A6 moves; `agents/__init__.py` exports those. A24 and A18's orchestration half move the rest in stage 5, and A25 then deletes the file. |
| `substrate/src/substrate/tools/background.py` | whole file to `agents/tools/background_tasks.py` | Move; the daemon and session words are defect A17. |
| `substrate/src/substrate/tools/tools.py` | names `:59–72, 86` and a library-only set to `tool.py`; `:73–85` and `TOOL_NAMES` `:88–114` to orchestration; `ToolContext`, `Tool`, `positive_int`, `_as_bool`, `ToolCancelled`, `ARG_ERROR_KEY` (`:141–175, 310–317, 470–490, 498–499`) to `tool.py`/`tool_arguments.py`; file Structs and bodies (`:177–219, 242–258, 298–355, 493–579, 606–634`) to `file_tools.py`; images (`:187–197, 357–467`) to `image_tools.py`; `web_fetch` (`:236–240, 582–602`) to `web_tools.py`; bash (`:127–138, 260–287, 637–864`) to `shell_tool.py`; `full_suite` (`:873–991`) to `suite.py`; schema and parsing (`:998–1203`) to `tool_arguments.py`; `Add`, `Mul`, `_add`, `_mul`, `CALCULATOR` (`:221–234, 290–296, 867–870`) to `examples/tool_loop/calculator.py`; `FULL_SUITE` (`:995`) deleted | Move and split (A6, A8); `FULL_SUITE` deleted (A7): it builds a `TaskTable` at import, rooted at the process folder. |
| `substrate/src/substrate/topologies/tool_loop/__init__.py` | Structs and `INJECTED_EVENT_KINDS`, constants (`:102–152, 660–662`) to `events.py`; `_LOOP_DISCIPLINE`, `_last_bash_nonzero`, `_answer_text`, `_model_factory` less the demo (`:84–94, 208–328`) to `model_step.py`; `emit_tool_progress`, `_build_tool_context`, `_tool_factory` (`:155–206, 350–515`) to `tool_runner.py`; `_Vocab`, `tool_loop_topology` (`:518–655`) to `topology.py`; script and calculator policy, walkthrough default (`:329–345, 556–558`) to `examples/tool_loop/` | Move (A2), rewrite (A10, A11), defects A19–A21. |
| `substrate/src/substrate/topologies/tool_loop/agency.py` | whole file to `research/assay/agency.py` | Move (A23). |
| `substrate/src/substrate/topologies/tool_loop/kinds.py` | `ToolCallOrigin` to `agents/tool_loop/events.py` | Move; it is a field value of `ToolCall`. |
| `substrate/src/substrate/topologies/tool_loop/substrate_tools.py` | `InspectRecordArgs`, `_INSPECT_RECORD_SCHEMA`, `_cap_tokens`, `_estimate_tokens`, `_sign_cursor`, `_verify_cursor`, `_filter_events`, `_inspect_record_impl`, `_records_near`, `make_inspect_record` (`:141–152, 303–695`) to `agents/tools/record_tools.py`; `_extract_application_name` (`:409–424`, renamed `run_name`: it reads `RunStarted.payload.name`, and "application" is orchestration's noun) and `_extract_terminal_output` (`:248–265`, renamed `terminal_output`) to `substrate.record_views.summary` (`record_views/summary.py`); the name constants (`:45–63`), `DaemonClient`, run/poll schemas, Structs and bodies (`:66–138, 177–300`), the list tools (`:154–175, 697–909`) to `orchestration/tools/` | Split (A9, A22). `inspect_record` reads any record through blocks; the other six read orchestration's nouns. The two extractors are projections of a record, used by both sides. |

Rows mapped: 12 of 12.

## 3. The checks

Run from `substrate/`.

1. `uv run lint-imports` with two forbidden contracts in `pyproject.toml`: `substrate.agents`
   may not import `substrate.session`, `substrate.cli`, `substrate.language`,
   `substrate.topologies`, `substrate.assay`; the building blocks (`substrate.kernel`,
   `.views`, `.termination`, `.record_views`, `.replay`, `.composition`, `.predicates`, `.joins`,
   `.testing`) may not import `substrate.agents`. No `ignore_imports` entry.
2. `! grep -rnE 'ModelRequest|ModelResponse|ModelUsage|Responder' src/substrate/kernel`
3. `git ls-files -z -- 'src/substrate/agents/*' | xargs -0 grep -niE 'daemon|session|substrate-ui|mcp|SUBSTRATE_[A-Z]' | grep -vE 'events.py:.*(MCP = "mcp"|K286)'`
   prints nothing. Through stage 4 the launch-variable set stays in `substrate/tools/tools.py`
   (`:130–138`), outside `src/substrate/agents`, and the suite takes it as an argument (section 5),
   so no exemption is needed; a stage-4 card that copies `_SUBSTRATE_LAUNCH_VARS` into `agents/`
   fails this check by design. The grep reads tracked files (`git ls-files`), not build output.
4. `! grep -rnE 'import _[A-Za-z]|_CURRENT_RUNTIME' src/substrate/agents`
5. `find src/substrate/agents -name '*.py' | xargs wc -l | awk '$2!="total" && $1>=500'` prints
   nothing; `! grep -rnE '^.{101,}' src/substrate/agents`.
6. `! grep -rnwE 'Cli[A-Z]\w*|Driver[A-Z]\w*|ContextTokens\w*|_extract_application_name|_as_bool|positive_int|decode_args|args_schema|suite_describe|ARG_ERROR_KEY|_achat|_tool_factory|_model_factory' src/substrate/agents`
   (after A18).
7. `! grep -rnE 'import_module|__import__|spec_from_file_location' src/substrate/agents`
8. `! grep -rnE '"(bash|write_file|read_file|edit_file)"' src/substrate/agents/tool_loop`: the
   loop compares tool names through the constants in `tools/tool.py`, not literals (today
   `tool_loop/__init__.py:215, 414, 486, 509`).
9. `! grep -rn 'FULL_SUITE\|CALCULATOR' src/substrate/agents`.

## 4. The cards

In order. Fields before functions. A move passes `git diff --color-moved` with tests changed only in
import paths. Every card runs checks 1–9 and its named gates, each alone.

**A1. Fields: the model call leaves the kernel. One card with building blocks B6, run as B6.** `ModelRequest`, `ModelResponse`, `ModelUsage`
(today in `kernel/event.py`, re-exported at `models.py:46`) and `Responder` (`kernel/protocols.py`,
`models.py:41`) move to `agents/model_call.py` with `joined_prompt`. Move. B6 and A1 write the same
`kernel/event.py` and `kernel/protocols.py` and neither passes CI alone, so they are one card,
run and merged once as building blocks B6 (master stage 3); A1's card-list row is a pointer that
needs B6 and writes nothing. This text is that card's agent-library half. `token_count.py` and
`tokenizers/` move in the same commit (ruling 3). No kernel Event kind carries `ModelUsage`: a grep
of `kernel/` finds it only in its own definition and `ModelResponse.usage` (`event.py:427–470`) and
in `protocols.py:52`. The card's size is its importers outside the kernel (about 61 references),
which change import path only. Gates: `tests/models/test_respond_to_adapters_396.py`, check 2.

**A2. Fields: the loop's Event kinds.** `ToolCall`, `ToolResult`, `FinalAnswer`, `ToolProgress`,
`ToolCallOrigin`, `INJECTED_EVENT_KINDS`, `FINAL_ANSWER`/`TOOL_CALL`/`TOOL_RESULT` to
`tool_loop/events.py`. Move, no field change: records carry these by class name. Gates:
`test_tool_loop_topology.py`, replay of the committed calculator record,
`substrate-ui/scripts/gen_kinds.py` output unchanged.

**A3. Fields: tool and argument types.** `Tool`, `ToolContext`, `ToolCancelled` to `tools/tool.py`;
each argument Struct to the module that owns its body. Move.

**A4. Model adapters split.** `models.py`, `ensemble.py`, `rate_limit.py`, `harness_streams.py` (less
`:73–88`) to section 1's modules. Move. Gates: `tests/models/`,
`test_harness_stream_283.py`, `test_ollama_astream_tools.py`, `test_capability_protocols_400.py`.

**A5. MCP naming leaves (master stage 5, with the orchestration card that creates the MCP channel
module).** In stage 4 A4 leaves `:73–88` in `models/harness_streams.py`, which nothing in
`substrate.agents` imports. `calls_substrate_mcp` to orchestration's MCP
channel module, `substrate-ui/orchestration/mcp_channel.py`, and `SUBSTRATE_MCP_SERVER` to
`orchestration/vocabulary/kinds.py`: `drivers/responders.py` reads the name and sits below the channel
(amended 2026-12-13); importers `session/topology.py`, `drivers/responders.py`, `substrate_boundary.py`, `tests/substrate_ui_boundary_names.py`
follow. Gate: `tests/session/test_mcp_channel_284.py`.

**A6. Tools split.** `tools.py` and `background.py` to `agents/tools/`. Move. Gates:
`test_tool_args_rest_of_suite_433.py`, `test_tool_args_read_family_432.py`,
`test_bash_deadline_101.py`, `test_background_commands_103.py`,
`test_background_table_registry_446.py`, `test_tool_progress.py`.

**A7. `FULL_SUITE` deleted; `full_suite` becomes `file_and_shell_suite(root, *, owner, tasks)`
with `root` required.** Rewrite that crosses layers. Callers today (grep `full_suite|FULL_SUITE`,
35 files outside `_deprecated/`): production `tools/__init__.py`, `tools/tools.py`,
`topologies/tool_loop/__init__.py`, `session/config.py`, `session/registry.py`,
`session/runs/build.py`, `session/runs/review.py`, `substrate-ui/daemon/sessions/build.py`,
`substrate-ui/substrate_boundary.py`; tests `tests/substrate_ui_boundary_names.py`,
`tests/support/_sandbox.py`, `tests/topologies/test_reference.py`, 15 files under
`tests/topologies/tool_loop/`, 7 under `tests/session/`, and substrate-ui's
`tests/test_server_session_patch_tools.py`, `tests/test_session_tool_suite_composition_228.py`.
Every production caller passes its root in the same commit. Gates: A6's, the seven `tests/session/`
files, the two substrate-ui tests, check 9.

**A8. The demo to examples.** `CALCULATOR`, `Add`, `Mul`, bodies, the script and calculator
policies and the walkthrough default to `examples/tool_loop/`. `tool_loop_topology` takes its
model step and tools with no defaults. Move. Gate: calculator record replays byte-identical
(conformance check 9).

**A9. `inspect_record` to `tools/record_tools.py`; the two record extractors to
`substrate.record_views.summary`.** Move. `_estimate_tokens` (`substrate_tools.py:356–361`) imports
`language.token_count.count_tokens` at call time; after A1 it imports `agents.token_count` at the
top of the module (ruling 3), and the upward import is gone. The extractors land after the
building blocks split `record.py` (1,024 lines today, card B14) as `record_views/summary.py`
(`run_name`, `terminal_output`), a View over a record that both this library and orchestration's
`tools/` read; it imports kernel public names only (`read_record`, `read_first_envelope`). Gates: `test_substrate_tools_inspect_record_227.py`, check 1.

**A10. The tool loop splits into model step, tool runner and topology, with public names.** Rewrite
of `tool_loop/__init__.py`. `_model_factory` and `_tool_factory` become `model_step` and
`tool_runner`; importers `session/topology.py`, `session/transcript.py` take the public names.
Specs and gates: `test_tool_loop_declared_387.py`, `test_session_declared_389.py`,
`test_prompt_fragment_role.py`, `test_prompt_fragment_bundle.py`, `test_tool_loop_topology.py`,
the calculator replay, check 8.

**A11. Progress through a public runtime accessor.** `emit_tool_progress` (`:175`) and
`_build_tool_context` (`:191`) import the kernel's private `_CURRENT_RUNTIME`. They call the public
accessor the building blocks provide. `session/runs/hold.py` imports `emit_tool_progress` and
follows. Gates: `test_tool_progress.py`, check 4.

**A12. One Ollama connection.** Rewrite. `_chat` (`:465–506`), `_achat` (`:508–544`) and
`astream_chat` (`:546–600`) repeat one retry loop and error text; `context_tokens` (`:702–720`) and
`vision_capable` (`:742–760`) repeat one `/api/show` call. `connection.py` owns one POST that retries
with backoff on connection errors and on 5xx other than 503, one streaming POST and one show read;
on 429 and 503 it raises `ProviderStatusError` at once (A15), so the rate limiter is the one retry
for those. Its session-test callers follow: `tests/session/test_native_streaming_frames.py`, `test_respond_streaming_frames.py`, `test_realmodel_session_compaction.py`. The sync `_chat` has test callers only
(`test_realmodel_ollama_num_ctx_truncation.py`, `test_cli_chat_218.py`, and three session tests);
it is deleted and they call `respond`. Gates: `tests/models/`, `test_respond_to_adapters_396.py`.

**A13. Capability Protocols state what an adapter declares.** Rewrite. Docstrings `:91–100,
112–122, 134–149, 158–175` cite line numbers in other files; they are cut to what each Protocol
states. `DriverMetadata` becomes `CommandMetadata`. `getattr(self, "_model",
type(self).__name__)` (`:236, 1054`) reads a field neither class has (`DeterministicResponder` sets only `_seed`, `_menu`; `CliResponder`, `:769–1060`, never sets `_model`), so recorded `ModelUsage.model` is already the class name; it becomes
`type(self).__name__`, stated. Gates: check 6, `test_capability_protocols_400.py`.

**A14. One `os` import in the command-line adapter.** `_subprocess_env` re-imports `os` (`:832`)
under the module import (`:32`). Folded into A4's move; no card of its own if the moved-lines
diff allows one-line edits, else a separate move-then-edit card.

**Defect cards.** Each changes behaviour. Each lands its failing test first.

**A15. Defect: the rate limiter retries on text, and multiplies retries.** `rate_limit.py:174–181`
retries any `RuntimeError` whose text holds "429" or "503". `OllamaResponder` never raises
`httpx.HTTPStatusError` (it wraps every HTTP error in `RuntimeError`, `models.py:541–544`), so the
typed branch `:168–173` is dead for the one adapter it wraps, and `Retry-After` is never read. The
wrapped responder has already retried `max_retries=3` times with backoff (`:525–539`), so one rate
limit costs up to 3 × 10 calls. Fix: `model_call.ProviderStatusError(status, retry_after,
body)`; the Ollama connection raises it at once on 429/503 without its own retry; the limiter
retries on that type only. Gates: `tests/models/test_rate_limit.py`, a new test with "429" in a
400 body.

**A16. Defect: a streaming command-line call has no timeout, and its stdin writer is unowned.**
`CliResponder.astream` (`:903–975`) never reads `self._timeout`; `arespond` with a stream format
delegates to it (`:982–988`), so a harness CLI that hangs never times out. `_feed` is started with
`ensure_future` and its task is dropped (`:942`); asyncio keeps only weak references to tasks.
Fix: a deadline over the read loop that kills the group as the cancel path does; keep the writer
task and await it. Gates: `test_harness_stream_283.py`, a new test with a sleeping fake CLI.

**A17. Defect: the background table names the daemon and the session.** Default folder
`substrate_home()/bash` (`background.py:157–160`), "its owner ended" (`:218`), "the daemon shut
down" (`:224`), "in this session" (`:186`). Fix: folder required; stop reasons are arguments; the
error says "for this owner". Foreground `bash` calls also create output files that are never
registered (`tools.py:691`) and never removed; the table removes a foreground call's files when it
did not move to the background. Gates: `test_background_table_registry_446.py`, check 3.

**A18. Defect: tool names written twice; the library names tools it does not hold; short names.**
`tools.py:79–85` and `substrate_tools.py:45–51` define the same seven names; `TOOL_NAMES`
(`:88–114`) holds eleven tools the library lacks. Fix: `tools/tool.py` holds the library's tools;
orchestration's names live once, with orchestration's tools (stage 5; until then they stay in
`substrate/tools/tools.py`, outside `substrate.agents`). Same card, full-word renames:
`CliResponder` → `CommandLineResponder`, `positive_int` → `positive_integer`, `_as_bool` →
`as_boolean`, `decode_args` → `decode_arguments`, `args_schema` → `arguments_schema`,
`suite_describe` → `describe_suite`, `ARG_ERROR_KEY` → `ARGUMENT_ERROR_KEY`, `required_params` →
`required_parameters`, `DriverIntrospectionUnavailable` → `IntrospectionUnavailable`,
`ContextTokensUnknown` → `ContextLengthUnknown`, `_extract_application_name` → `run_name`. Gates: check 6, `test_tool_count_args_097.py`.

**A19. Defect: `fetch_url_image` always fails.** `_fetch_url_image` calls `_read_image(root,
ReadImage(tmp))` with no `ctx` (`tools.py:464`); `_read_image` raises "no active run record" when
`ctx` is None (`:412–416`). Fix: pass `ctx` through. Gate: a new test in
`test_tool_args_read_family_432.py` that runs it with a context (Chrome stubbed).

**A20. Defect: the wrap-up step does not call the model.** The module and topology docstrings say
the budget fires the model "once more with tools disabled" (`__init__.py:19–21, 544–547`). The
model step returns at once with `_answer_text(results)`, the last tool output (`:242–244`), and
never calls the responder. Fix, one of two, decided in the card against `test_tool_loop_topology.py`:
call the responder with no tools and record its answer, or state the behaviour in both docstrings.
The calculator record does not reach the budget, so its replay is the gate either way.

**A21. Defect: the repeated-write guard matches file names, not paths.** `__init__.py:414, 510`
compare `Path(args[0]).name`: `a/main.py` then `b/main.py` is refused. `agency.py:151` counts the
same way. Fix: compare the path resolved against the suite root. Gates: a new runner test; A23
carries the agency fix.

**A22. Defect: `inspect_record` paging drops a filter and reports a bad cursor as success.** The
cursor payload (`substrate_tools.py:593–600`) and its decode (`:487–492`) omit `time_range`, so
page two of a time-filtered read returns events outside the range. A tampered cursor returns
`{"ok": False, ...}` as the tool's output (`:485`); the runner treats any return as `ok=True`
(`__init__.py:511–513`), so the model sees a success whose body says failure. Fix: carry
`time_range`; raise `ValueError` on a bad cursor, as the unknown-format path does (`:613`). Gate:
`test_substrate_tools_inspect_record_227.py` plus two new cases.

**A23. `agency.py` to research.** Move to `research/assay/agency.py` with `test_agency.py`; the
A21 path fix lands there. `test_tool_loop_topology.py` drops its agency import.

**A24. Orchestration's tools leave (master stage 5).** The six tools, their Structs, schemas, `DaemonClient` and
names move to `orchestration/tools/`. Move on this side. `list_records`' docstring (`:731–733`)
says it reads `payload.topology`; the code reads `payload.name` through
`_extract_application_name` (`:778`): the docstring is corrected in orchestration's card. Gates:
`test_substrate_tools_run_topology_226.py`, `test_substrate_tools_list_228.py`,
`test_tool_args_substrate_tools_436.py`, `tests/support/substrate_tools_pre_seam_436.py` move
with them.

**A26. The tool-loop scripts follow the library (stage 4, before A25).** Rewrite. `scripts/run_tool_agent.py`
and `scripts/eval_agent_models.py` import `substrate.models`, `substrate.tools` and
`substrate.topologies.tool_loop` (`run_tool_agent.py:27-33`, `eval_agent_models.py:24-28`); both import
`substrate.agents` by public name and call `file_and_shell_suite(workdir)` for the retired `FULL_SUITE`
and `full_suite` (A7). `run_tool_agent.py` drops `--delegate` (`:50-66, 119-123`): it imports
`substrate.session.delegate.make_delegate` (`:32`), the program's delegation, which no substrate file
may import after stage 5. `Dockerfile.arena` keeps running the script. Gate: `--help` on both exits 0;
building blocks C11's script grep.

**A27. Every name in the agent library is a full word (rename; stage 6, after building blocks B20; added 2026-12-13).** `python3 scripts/check_names.py --count substrate/src/substrate/agents` prints the names `names.json` allows. Each becomes a full word with its callers, in `substrate-ui` too, in the same commit; the entries leave `scripts/baselines/entries/agent-library-A27.json`. Gate: `check_names.py` names no file under `substrate/src/substrate/agents`; `uv run pytest tests/agents`.

**A25. The old packages go.** `substrate/models/`, `substrate/tools/`,
`substrate/topologies/tool_loop/` are deleted once nothing imports them;
`tests/substrate_ui_boundary_names.py` and `substrate_boundary.py` re-point to `substrate.agents`
until O-16 deletes the latter. Needs A26 and building blocks R6, so no script imports the old packages. Gate: checks 1–9, the full suite, building blocks C11's script grep.

## 5. Needs and contradictions

**From the building blocks.** A public accessor for the current runtime, its loop and the current
record root (A11; today `kernel.runtime._CURRENT_RUNTIME`, `current_record_root`). `BlobStore`
public (A6, `tools.py:360`). `read_record`, `read_first_envelope`, `RunStatus`, `RUN_STARTED`,
`narrate`, `narration_summary`, `run_graph`, `first_divergence` public (A9). `record_views/summary.py`
(building blocks target table) takes `_extract_application_name` and `_extract_terminal_output` as
the public projections `run_name` and `terminal_output` (A9). The
kernel drops the model types in A1's commit. `examples/` and `research/` exist (A8, A23).
`canonical_bytes`, `describe_error`, `ViewName`, `PerEvent`, `Trigger`, `Producer`, `View`,
`Topology`, `Initial`, `KindBuffer`, `any_of`, `quiescence`, `threshold_count` are public names
(`__init__.py:49–59`). The split of `record.py` lands before A9 adds the two projections.

**From orchestration.** Takes `DriverFamily`, `DriverParamKey`, the MCP names, the six tools and
their names (A5, A18, A24). Passes its own task folder, stop reasons and the launch-variable set to
`file_and_shell_suite`; the set at `tools.py:130–138` moves to orchestration and the suite takes
`environment_exclusions` (A17, folded with the suite rewrite A7). In stage 4 the set stays
where it is and the suite takes it as an argument; the move to orchestration is stage 5. Passes Imports `model_step`, `tool_runner`, `emit_tool_progress` by public name
(A10, A11). Uses `astream_tools` and `achat_tools_metered` from `session/topology.py`; both stay
public on `OllamaResponder`.

**From the building blocks and the substrate tests.** Building blocks E5 moves `best_of_n`,
`code_review` and `coding_flow` into `agents/patterns/` after A2, with E2's gate rewrite and B3's
`on_failure` move landed first so no pattern imports `substrate.cli` or `kernel.errors.on_failure`.
Substrate tests 2-F1 creates `agents/testing/` after A1–A3, so its doubles import `model_call` and
`tools/` at their final paths.

**Order.** Stage 3: A1, carried out inside building blocks B6 as one card (B6 and A1 write the same
`kernel/event.py` and `kernel/protocols.py`, and either alone fails CI). Stage 4: A2–A4, A6–A17,
A19–A23, A26. A25 in stage 4 deletes
only `substrate/topologies/tool_loop/`; `substrate/models/` and `substrate/tools/` keep the names
orchestration takes (A5's two, A18's orchestration names, A24's six tools, the launch-variable set)
until stage 5. Stage 5: A5, A18's orchestration half and A24, each with the orchestration card that
creates its home; then A25 deletes `substrate/models/` and `substrate/tools/`. A1, A2 before any
orchestration card that moves the session topology.

**Contradictions with the master plan, from the full read.**

1. Master §8 stage 4 now lists A1–A4, A6–A17, A19–A23, and A18 and A25 in part, with A5, A24 and
   the rest of A18 and A25 in stage 5, as this plan's order does. Two differences remain, recorded
   for the master plan: A1 is stage 3 inside building blocks B6, so stage 4 should not list it; and
   A26 (the tool-loop scripts, stage 4, before A25) is in no stage row.
2. The record extractors (`substrate_tools.py:248–265, 409–424`) are needed by both the agent
   library and orchestration. The master plan names no home; this plan places them in
   `substrate.record_views.summary` (a View over a record, building blocks target table) by what
   they are.

**Seam rows (from the correctness review of 2026-12-11).** `substrate/agents/testing/` holds, beside `__init__.py`, the scripted responders `substrate/agents/testing/responders.py` and the tool-argument doubles `substrate/agents/testing/tool_arguments.py`, which substrate tests part 2 moves out of `tests/support/`.
