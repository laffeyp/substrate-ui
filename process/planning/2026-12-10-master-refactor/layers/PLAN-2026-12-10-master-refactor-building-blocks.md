# PLAN: the master refactor, building blocks, examples and research

*2026-12-10. A layer plan under `PLAN-2026-12-10-master-refactor.md`, bound by its goal, principles, layers, nouns and the nineteen rulings of its section 6. Part read: `../coverage/reading/part-building-blocks-1.txt`, 139 files under `substrate/src/substrate/`, 28,718 lines at 100 columns. This replaces the earlier draft, whose header described the test harness and whose rows rested on signature reads.*

**Read in full: 139 of 139 files.** Every file in the part was read with `Read`, start to end, no ranges. Beside them: the master plan, the earlier draft of this file, `substrate/pyproject.toml` lines 160-250 (the import-linter block), and greps for callers named in section 5 and in the cards. No file in the part was skipped or read in part. After review finding 6, the 40 files of `substrate/scripts/` were read the same way for section 2a.

## 0. What the code is today

- **The package is four things in one tree.** The kernel and the library over it (`kernel/`, `composition.py`, `joins.py`, `predicates.py`, `record.py`, `replay.py`, `termination.py`, `testing.py`, `views.py`, `conformance/`, most of `cli/`); text measures (`language/`); research (`assay/`, `topologies/swebench_solver/`, `topologies/_shared/instruments/`); examples and the program's applications (`topologies/`). `cli/` also holds the program's own verbs (`chat`, `daemon`, `session`, `builder`, `bundle`, `handoff`, `language`), which import `substrate.session` and `substrate.topologies.tool_loop` (`chat.py:18-23`, `bundle.py:11-12`, `handoff.py:12`, `language.py:11-12`).
- **The kernel imports upward three times**, each function-local and each listed in `pyproject.toml` `ignore_imports`: `kernel/view.py:36` imports `substrate.views`, `kernel/producer.py:89` imports `substrate.composition`, `kernel/topology.py:256` imports `substrate.termination`.
- **The kernel holds model vocabulary**: `ModelUsage`, `ModelRequest`, `ModelResponse` (`kernel/event.py:419-471`), `Responder` (`kernel/protocols.py:49-65`), a comment naming `RateLimitedResponder` (`kernel/errors.py:120`), and comments naming the daemon, `SessionRegistry`, `runs/hold.py` and `tool_loop` (`kernel/runtime.py:146-150, 700-713, 716-718`).
- **Merged files carry two modules each**: `kernel/errors.py:111-150` is a second module (`on_failure`, its own SPDX header at 111); `kernel/event.py:310-417` is the envelope types after the lifecycle structs (second docstring at 312); `kernel/constants.py:141-222` holds names, `RunPhase` and `substrate_home` after the limits; `kernel/topology.py:149-415` is the declaration builder after the registration records.
- **Eleven files are over 500 lines at 100 columns**: `assay/swebench.py` 1,194; `record.py` 1,056; `assay/coding_problems.py` 998; `kernel/runtime.py` 903; `language/catalog.py` 865; `kernel/bus.py` 777; `conformance/conformance.py` 702; `assay/report.py` 638; `kernel/log/record.py` 633; `assay/swebench_suite.py` 566; `cli/chat.py` 513.
- **A record ends at its first `RunFinalised` for every follower**: `kernel/log/live.py:109-119` returns on the first `RUN_FINALISED`; `cli/tail.py:72` calls it with `until_finalised=True`; `cli/chat.py:161-163` stops its stream on the same kind. `Runtime.resume` on a finalised record appends an external event after `RunFinalised` with no new `RunStarted` (`kernel/runtime.py:489-535` checks nothing about the last frame), and `append_at_rest` refuses a finalised record (`kernel/runtime.py:852-858`).

## 1. The target

Placement follows what a thing is. Every module below is under 500 lines at 100 columns; line counts are estimates from the current text, and `check_file_size.py` decides. "May import" names package modules only; the standard library, `msgspec`, `rfc8785`, `ulid`, `click` and `rich` are allowed where used today.

### 1.1 The kernel: `substrate/src/substrate/kernel/`

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `kernel/__init__.py` | (package) | none | none | none | 4 |
| `kernel/constants.py` | Limit | the tuning defaults (segment, frame, blob, admission, fsync, budget, poll) and the JSON-safe integer range | none | none | 60 |
| `kernel/kinds.py` | Kind | the reserved namespace, the twelve lifecycle kinds, `LIFECYCLE_SCHEMA_VERSION`, `VOCAB_VERSION`, `FAILURE_KINDS`, `InvalidReason`, `RunStatus`, `RunFailureReason`, `RunPhase` | none | none | 150 |
| `kernel/names.py` | Name | how a declaration derives a wire name: kebab case, `wire_kind`, the id NewTypes, the always-true predicate | none | none | 45 |
| `kernel/encoding.py` | Canonical bytes | RFC 8785 encoding, the type whitelist, content hash | none | `constants`, `kinds` | 200 |
| `kernel/errors.py` | Error | the kernel's exception types and `describe_error` | none | none | 110 |
| `kernel/envelope.py` | Event | the frame: `Event`, `ProducerRef`, `BlobRef`, `Subscription`, `build_envelope` | none | none | 160 |
| `kernel/lifecycle.py` | Lifecycle event | the twelve lifecycle structs, the `RunStarted` manifest structs, `Fingerprint`, `LIFECYCLE_STRUCT_BY_KIND` | none | `kinds`, `envelope` | 310 |
| `kernel/external_event.py` | `ExternalEvent` | what an event from outside the topology must be (not reserved, canonical), the entry point that made it, and how one is appended to a record at rest | the frames it appends to a record at rest, which no Runtime holds: it takes the record's lock first, so the two writers of a record never overlap (the Runtime while a run is live, `append_at_rest` while none is) | `kinds`, `encoding`, `envelope`, `errors`, `log.*`, `termination` | 170 |
| `kernel/protocols.py` | Shape | the structural shapes the runtime drives: `ProducerShape`, `ViewShape`, `EmbeddedShape` (an `export_map` and a `start()` that gives a Producer body, which the lowering dispatches on), `ProducerFactory`, `TriggerContext` | none | `envelope` | 95 |
| `kernel/producer.py` | Producer | a Producer declaration and its derived kind (`Producer`, `Body`, `ContextBody`) | none | `names` | 65 |
| `kernel/route.py` | Route | `Route`, `Slot` and their derived ids | none | `names` | 57 |
| `kernel/view.py` | View | the declaration-side View handle | none | `names` | 30 |
| `kernel/trigger.py` | Trigger | firing policies, cooldowns, `Ctx`, `Trigger` and its derived id, and the `Predicate[E]` type its triggers take (merged from `kernel/predicate.py`, 22 lines, which hid no decision and had no other user) | none | `encoding`, `envelope`, `names`, `producer`, `route`, `view` | 265 |
| `kernel/termination.py` | `TerminationPolicy` | `Decision`, `TermContext`, `TerminationPolicy`, and `quiescence` (the default every lowering needs) | none | none | 105 |
| `kernel/registration.py` | Registration | the lowered run structure: `Registration`, the `*Reg` records, `Cap`, `Budget`, `Registrable`, `RegistrationError` | none | `errors`, `protocols`, `envelope`, `termination`, `trigger` | 150 |
| `kernel/topology.py` | Topology | the author's frozen arrangement and its lowering: `Initial`, `Fragment`, `Topology`, `_producer_kind_reg` | none | `registration`, `names`, `kinds`, `errors`, `envelope`, `producer`, `route`, `trigger`, `view`, `termination` | 280 |
| `kernel/subscription_index.py` | Subscription index | which subscribers an event reaches, in registration order | the index, built once per run | `envelope` | 60 |
| `kernel/firing.py` | Firing | when a Trigger fires: predicate budget, quarantine, logical cooldown, firing policy, input build | `quarantined`, `pred_violations`, `trigger_match_count`, `trigger_last_fired_match`, `fired`, `seen`, constructed by `Firing.__init__` (today `bus.py:234-243`); the Bus reads only `firing.quarantined_count` | `envelope`, `kinds`, `errors`, `protocols`, `subscription_index`, `trigger`, `log.sidecar` | 240 |
| `kernel/producer_input.py` | Producer input (building) | resolving a firing's input: canonicalisation, blob offload, the input fields (`_resolve`, `_maybe_offload`, `_producer_input`, `_resolved_input_fields`, `bus.py:431-568`) | none | `encoding`, `envelope`, `errors`, `log.inputs`, `log.blobstore` | 145 |
| `kernel/bus.py` | Bus | the single writer: admission, the writer loop, the sequence counter, the six-step cycle, the one append path | `inbox`, `credits`, `control`, `scheduled`, `next_seq`, `in_cycle`, `staged`, `counts`, `inflight`, `started_total`, `ended_total` | `constants`, `kinds`, `encoding`, `errors`, `envelope`, `firing`, `producer_input`, `subscription_index`, `log.sidecar` | 410 (768 physical today, less 220 for B2/B5's cuts and 138 for `producer_input`) |
| `kernel/supervisor.py` | Producer task | Producer tasks, their budgets, cancellation | `tasks`, `task_by_instance`, `kind_by_instance`, `parent_by_instance`, `cancel_reasons`, `began` | `kinds`, `errors`, `envelope`, `bus`, `termination`, `registration` | 305 |
| `kernel/run_manifest.py` | Run manifest | what `RunStarted` records about a registration (schemas without descriptions, fingerprints, export maps, config) | none | `lifecycle`, `kinds`, `registration` | 110 |
| `kernel/run_finalisation.py` | Finalisation | consulting the TerminationPolicy, the finalisation payload, the stuck-quiescent and kernel-error terminals | none: its functions return the decision and the payload, and the Runtime writes `_phase`, `_final_payload`, `_kernel_error` | `kinds`, `encoding`, `errors`, `termination` | 170 |
| `kernel/run_result.py` | Run result | `RunResult` and `current_record_root` (`runtime.py:84-125`) | none | `kinds` | 50 |
| `kernel/run_start.py` | Run start | opening a run: a fresh `RunStarted` (`_bootstrap`, `runtime.py:452-488`), restoring one from its record, and starting the next run on a finalised record (ruling 6) | none: it returns the restored `next_seq`, counts and `run_id`, and the Bus and the Runtime write them | `kinds`, `envelope`, `lifecycle`, `external_event`, `registration` | 180 |
| `kernel/runtime.py` | Runtime | one run's lifecycle: lock, record writer, sidecars, building the Bus and supervisor, `run`, `resume`, `inject_event`, `cancel_producer`, `live_instances`, `current_record_root` | `_phase`, `_run_id`, `_replay_ceiling`, `_record_closed`, `_last_event`, `_final_event`, `_loop` | every kernel module above except `topology` | 466 (888 physical today, less 343 for the cuts B11 names, 37 for `_bootstrap`, 42 for `RunResult`; `check_file_size.py` decides, and B11 does not close over 500) |
| `kernel/log/__init__.py` | (package) | none | none | none | 4 |
| `kernel/log/blobstore.py` | Blob | the content-addressed blob store | blob files | `errors`, `envelope` | 110 |
| `kernel/log/framing.py` | Frame | frame, verify and recover one line | none | `constants`, `encoding`, `errors` | 127 |
| `kernel/log/inputs.py` | Producer input | the accepted input types | none | `errors`, `envelope` | 58 |
| `kernel/log/locking.py` | Lock | the persistent root's exclusive lock | `.lock` | `errors` | 73 |
| `kernel/log/record_writer.py` | Record (writing) | segments on disk: framing, fsync policy, seal on roll, the advisory manifest | segment files, `manifest.json` | `constants`, `errors`, `envelope`, `log.framing`, `log.blobstore` | 260 |
| `kernel/log/record_reader.py` | Record (reading) | reading segments: seq contiguity, torn tail, first/last envelope, ranges, blob redemption, recovery | the hot segment's truncation on recovery | `constants`, `errors`, `envelope`, `log.framing`, `log.blobstore` | 390 |
| `kernel/log/live.py` | `Follower` | following a growing record from a cursor across segments and across runs (B8) | the per-segment cursors | `kinds`, `constants`, `log.framing`, `log.record_reader` | 150 |
| `kernel/log/read_model.py` | Record (read model) | a record read once: cached frames, the list of runs, each run's manifest, the firing index, `Explanation` | its cache | `kinds`, `errors`, `envelope`, `lifecycle`, `log.record_reader` | 290 |
| `kernel/log/sidecar.py` | Sidecar | off-bus diagnostic and writer-stats files | sidecar files | none | 145 |

### 1.2 The library over the kernel: `substrate/src/substrate/`

Paths in this table are relative to `substrate/src/substrate/`; as module paths, `home.py` is `substrate/home.py` and `record_views/` is `substrate/record_views/`.

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `__init__.py` | Public API | the written `__all__` and `__version__` | none | kernel, library | 120 |
| `__main__.py` | (entry) | `python -m substrate` runs `cli.main` | none | `cli` | 8 |
| `home.py` | Home | the per-user state root (`SUBSTRATE_HOME`, else `~/.substrate`) | none | none | 20 |
| `failure.py` | Failure path | `on_failure`: a body's exception becomes one declared event | none | none | 45 |
| `composition.py` | Embedded substrate | an inner run inside a Producer, exported onto the outer Bus; `Embedded` (which satisfies `kernel.protocols.EmbeddedShape`), `EmbeddedSubstrate`, `EmbeddedInput` | the inner record (through its Runtime) | kernel | 370 |
| `joins.py` | Join | the counted fan-in over a View | none | kernel | 78 |
| `predicates.py` | Predicate recipe | `completed(p)` | none | kernel | 35 |
| `termination.py` | Termination recipe | `threshold_count`, `finalise_on`, `all_completed`, `cancel_all_others`, `pause_await_input`, `any_of`, `all_of` | none | kernel | 125 |
| `views.py` | View (standard) | `BufferView`, `KindBuffer`, `KindCount`, `PerKindLatest`, `StartedCompletedCounts`, `kind_buffer` | each View's fold | kernel | 150 |
| `replay.py` | Replay | levels 1, 2, 3a gate, 3b refusal, over each run of a record | none | kernel | 300 |
| `testing.py` | Test assertion | record assertions for tests only | none | kernel | 50 |
| `record_views/__init__.py` | (package) | none | none | none | 5 |
| `record_views/graph.py` | View (graph) | `topology_graph`, `run_graph` over the list of runs | none | kernel | 280 |
| `record_views/provenance.py` | View (provenance) | `explain_producer`, `trace_ancestry`, `view_at`, `decisions_between` | none | kernel | 130 |
| `record_views/divergence.py` | View (divergence) | D-8 comparison: `first_divergence`, `all_divergences`, `frame_sort_key`, name maps | none | kernel | 350 |
| `record_views/narration.py` | View (narration) | the prose beats and `narration_summary` | none | kernel | 240 |
| `record_views/summary.py` | View (summary) | `run_name` (the first frame's `RunStarted.payload.name`) and `terminal_output` (the payload of the last envelope whose kind is not `substrate.*`), today `_extract_application_name` and `_extract_terminal_output` in `topologies/tool_loop/substrate_tools.py:248-265, 409-424`; written by agent library A9, read by `agents/tools/record_tools.py` and orchestration's `tools/` | none | kernel | 50 |
| `assay_format.py` | Assay cell | the cells JSONL row, the meta and cases sidecars, `Verdict`, the closed set of no-verdict reasons, `provenance_status` (ruling 5) | none | none | 210 |
| `conformance/__init__.py` | (package) | none | none | none | 3 |
| `conformance/report.py` | Conformance report | `Status`, `CheckResult`, `ConformanceReport`, `run_conformance` | the temp roots it makes | `conformance.*` | 110 |
| `conformance/run_checks.py` | Conformance check (run) | checks 1-9 and their fixture topology | records under the temp root | kernel, library | 330 |
| `conformance/record_checks.py` | Conformance check (record) | checks 10-17 | records under the temp root | kernel, library | 290 |
| `conformance/performance.py` | Append rate | the N-PERF-1 reference shape and its measurement | one record | kernel, `views`, `termination` | 145 |
| `cli/__init__.py` | Command group | the `substrate` group and which verb modules attach | none | `cli.*` | 40 |
| `cli/common.py` | Command support | exit codes, the stderr console, `path.py:attr` loading, event-line format, the tailing driver | `sys.modules` entries it loads | kernel, library | 170 |
| `cli/conformance.py`, `cli/inspect.py`, `cli/install.py`, `cli/narrate.py`, `cli/replay.py`, `cli/resume.py`, `cli/run.py`, `cli/statistics.py` (the `stats` verb), `cli/tail.py`, `cli/validate.py` | Command | one verb each, as named | none (stdout, stderr) | `cli.common`, kernel, library | 30-120 each |

### 1.3 Text measures: `substrate/src/substrate/language/` (ruling 3)

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `language/__init__.py` | (package) | the measures' public names | none | `language.*` | 22 |
| `language/text.py` | Text (substrate-text-1) | tokenisation, sentences, units, format counts | none | none | 375 |
| `language/lexicon.py` | Lexicon | the lexicon files and the longest-match matcher | its `cache` | `language.text` | 176 |
| `language/measures.py` | Form measure | each one-text measure to its published definition | its `cache` | `language.text` | 357 |
| `language/profile.py` | Profile | every one-text measure with its parameters and instrument hash | its `cache` | `language.*` | 218 |
| `language/relation.py` | Relation measure | measures between two texts | its `cache` | `language.*` | 143 |
| `language/drift.py` | Drift | the Page-Hinkley test (the watch list leaves, card L2) | the detector's running sums | none | 145 |
| `language/catalog/__init__.py` | Measure description | `Measure`, `Family`, `CATALOG` assembled from the three families | none | `language.catalog.*`, `language.measures` | 60 |
| `language/catalog/form.py`, `language/catalog/lexicon.py`, `language/catalog/relation.py` | Measure description | each family's entries (name, short name, unit, range, explanation) | none | `language.catalog` | 300, 330, 90 |

### 1.4 Folders beside the package (rulings 1, 2): `substrate/examples/`, `substrate/research/`

Neither is imported by the package or by substrate-ui. Each imports `substrate` and `substrate.agents` by public name only (check C9).

| Path | Noun | Decision hidden | State it alone writes | May import | Lines |
|---|---|---|---|---|---|
| `examples/conversation/engine.py` | Conversation | the N-speaker round-robin, its transcript View and slots | none | `substrate`, `substrate.agents` | 320 |
| `examples/conversation/instruments/common_ground.py`, `grader.py`, `repair.py`, `scoring.py` | Instrument | each conversation side-Producer; the proper scoring rules | none | `substrate.agents` | 45, 72, 51, 126 |
| `examples/conversation/score.py` | Calibration score | scoring a record's `Grade` events (was `substrate score`) | none | `substrate`, `examples.conversation.instruments` | 60 |
| `examples/debate.py`, `intel_asymmetry.py`, `prisoners_dilemma.py`, `natural_conversation.py` | Example | each conversation configuration | none | `examples.conversation` | 49-112 |
| `examples/adversarial_pair.py`, `code_evolution.py`, `game_of_life.py`, `pair_coding.py`, `recursive_decomposition.py` | Example | each demonstration topology | none | `substrate`, `substrate.agents` | 196-428 |
| `examples/spec_references/ensemble.py`, `pipeline.py`, `codesynth.py`, `walkthrough.py` | Spec reference | the product spec's R-1, R-2, R-3 and their walkthrough runner | records it runs | `substrate`, `substrate.agents` | 153, 328, 233, 219 |
| `examples/ci_configurations.py` | CI configuration | the deterministic zero-argument factory for each example whose record is committed | the fixture repos under `substrate_home()` | `examples.*`, `substrate` | 160 |
| `research/assay/*.py` | Assay | suites, arms, oracles, runs, statistics (`statistics.py`, from `stats.py`), reports, pre-registration, the coding bank | cells files, records | `substrate`, `substrate.agents`, `research.*` | each under 500 |
| `research/swebench/*.py` | SWE-bench | the harness adapter, grading, workspaces, backends, the matrix | report directories, clones, containers | `substrate`, `substrate.agents`, `research.*` | each under 500 |
| `research/swebench/solver/*.py` | SWE-bench solver | localise, repair, apply, select, firewall, records | clones | `substrate`, `substrate.agents` | each under 500 |
| `research/scripts/*.py` | Research run | one experiment's command line: its environment, its output folder, its printed table | cells files, records, report folders under `process/runs/` | `substrate`, `substrate.agents`, `research.*` | each under 500 |
| `scripts/*` (stays) | Maintenance script | the measures' data builds, the gates, the record generators, the tool-loop diagnostics (section 2a) | the files it builds | `substrate`, `substrate.agents`, `examples`, `research` | each under 500 |

### 1.5 What leaves this layer

| Goes to | Contents | Rule |
|---|---|---|
| `substrate/src/substrate/agents/` (agent library plan) | `ModelUsage`, `ModelRequest`, `ModelResponse`, `Responder`; `language/token_count.py` and `tokenizers/` | master §7: the kernel holds no model type; a prompt's token count is model-request work |
| `substrate/src/substrate/agents/patterns/` (ruling 1) | `best_of_n` (+`contracts`), `code_review` whole, `coding_flow` (+`gate`, `task`) | each is imported from another folder: section 6, item 2 |
| `substrate-ui/orchestration/applications/` (ruling 2) | `applications/__init__.py`, `best_of_n_verified.py`, `fanout_review.py`, `research_sweep.py`, their three CI factories (`topologies/__init__.py:95-160`) | the program's applications |
| `substrate-ui/orchestration/` (ruling 8) | CLI verbs `bundle`, `handoff`, `language` | they import `session.*` |
| `substrate-ui/orchestration/language/` (ruling 3) | `Group`, the group of each measure, `RELATION_LANES`, `drift.WATCHED` | they name the program's settings (section 6, item 3) |
| `substrate-ui` daemon layer (ruling 8) | `_daemon`, `builder`, `chat`, `daemon`, `session`, `interpreter` | the program's process and verbs |

**Module count.** Kernel 37, library 33 (counting each `cli/` verb), text measures 11: 81 modules in the building-blocks layer and its measures. Beside them, 43 example and research modules (section 2 names each).

## 2. The mapping

One row per file in the part, 139 rows, paths exactly as listed. Targets in `substrate/` are relative to `substrate/src/substrate/` unless they start with `examples/` or `research/`, which are relative to `substrate/`. "Move" is checked as a move (`git diff --color-moved`); "rewrite" names its card.

| `substrate/src/substrate/__init__.py` | `__init__.py` | rewrite, card B16. Today only `__version__` (lines 20-28); the docstring cites the retired `substrate.api` (11-13). Becomes the written public surface. |
| `substrate/src/substrate/__main__.py` | `__main__.py` | move. Unchanged. |
| `substrate/src/substrate/assay/__init__.py` | `research/assay/__init__.py` | move. Docstring lines 11-13 cite `substrate.models` and `substrate.api`; rewritten in R1. |
| `substrate/src/substrate/assay/cells.py` | rows/meta/sidecar readers and `provenance_status` (lines 36-109, 244-270) to `assay_format.py`; suite reconstruction and `report_from_cells` (112-241, 273-293) to `research/assay/cells.py` | move, card B14a. The format is ruling 5's; rebuilding a Suite needs the coding bank (19-20, 133), which is research. |
| `substrate/src/substrate/assay/coding.py` | `research/assay/coding.py` | move. Imports `coding_flow` (35-41), which goes to `substrate.agents.patterns`. |
| `substrate/src/substrate/assay/coding_problems.py` | `research/assay/coding_problems/__init__.py` (`_p`, `coding_problem_bank` assembling the families), `numbers.py` (lines 172-321), `strings.py` (322-418 and 40-171), `lists.py` (419-523), `parsing.py` (524-620), `algorithms.py` (621-709) | move, card R3. 998 lines at 100 columns; problem data moves byte for byte, bank order unchanged. |
| `substrate/src/substrate/assay/conformance.py` | `research/assay/control_check.py` | move. Renamed so it does not read as the kernel's conformance. Imports `kernel.constants` and `kernel.log.record` (19-20); C9 makes them public names. |
| `substrate/src/substrate/assay/oracle.py` | `Verdict` (38-54) to `assay_format.py`; the rest to `research/assay/oracle.py` | move, card B14a. `Verdict` is a cells-row field (`cells.py:56-60`). |
| `substrate/src/substrate/assay/preregistration.py` | `research/assay/preregistration.py` | move. |
| `substrate/src/substrate/assay/report.py` | `research/assay/report.py` (`ArmReport`, `RunUnpublishable`, `Report`, `build_report`, lines 37-191, 331-622) and `research/assay/arm_measures.py` (`_cell_passed`, `_Mid`, `_extract_reason`, `_repro_aggregate`, `_arm_trial_bools`, 193-328) | move, card R3. 638 lines. Line 34 imports `REASON_HARNESS_ERROR` from SWE-bench into the generic report; it reads the constant from `assay_format` (card B14a). |
| `substrate/src/substrate/assay/run.py` | `research/assay/run.py` | move. |
| `substrate/src/substrate/assay/stats.py` | `research/assay/statistics.py` | move, renamed to a full word. |
| `substrate/src/substrate/assay/suite.py` | `research/assay/suite.py` | move. Line 21 re-exports `kernel.topology.Topology`; it imports the public `substrate.Topology`. |
| `substrate/src/substrate/assay/swebench.py` | `research/swebench/predictions.py` (key constants, `make_prediction`, `write_predictions`, `read_resolved`, `read_run_report`, `verify_constants`, 50-58, 168-254), `research/swebench/harness.py` (`HarnessOutcome`, timeouts, `run_swebench`, `run_swebench_one`, container kill, harness events, `grade_patch`, 122-166, 257-538, 571-600), `research/swebench/oracles.py` (`swebench_oracle`, `SwebenchRecordOracle`, `SwebenchLogProjectionOracle`, `SwebenchExtractOnlyOracle`, record readers, recall, 541-568, 603-993), `research/swebench/batch_grade.py` (996-1127); reason constants (60-119) to `assay_format.py` | move, card R3. 1,194 lines. Line 42 imports `cli.interpreter`; card R2. |
| `substrate/src/substrate/assay/swebench_agent.py` | `research/swebench/container_agent.py` | move. |
| `substrate/src/substrate/assay/swebench_container.py` | `research/swebench/container.py` | move; card R5 quotes the paths it hands the shell (lines 110, 121). |
| `substrate/src/substrate/assay/swebench_errors.py` | `research/swebench/errors.py` | move. |
| `substrate/src/substrate/assay/swebench_grade_producer.py` | `research/swebench/grade_producer.py` | move. |
| `substrate/src/substrate/assay/swebench_host.py` | `research/swebench/host.py` | move. |
| `substrate/src/substrate/assay/swebench_matrix.py` | `research/swebench/matrix.py` | move. |
| `substrate/src/substrate/assay/swebench_solve_and_grade.py` | `research/swebench/solve_and_grade.py` | move; the missing SPDX header (line 1) is added in R1. |
| `substrate/src/substrate/assay/swebench_suite.py` | `research/swebench/suite.py` (payload, cloning, `prepare_swebench_case`, suites, 42-278, 352-387, 500-535) and `research/swebench/arms.py` (`solver_topology_from_payload`, `swebench_solver_arm`, `swebench_solve_and_grade_arm`, 281-349, 433-497) | move, card R3. 566 lines. `_repair_and_grade_topology_from_payload` (390-430) has no caller and passes `instance_id=run_id` (420); deleted, card R4. |
| `substrate/src/substrate/assay/swebench_workspace.py` | `research/swebench/workspace.py` | move. |
| `substrate/src/substrate/cli/__init__.py` | `cli/__init__.py` | rewrite, card B17. Bare `substrate` invokes `chat` (lines 36-37), which leaves; the docstring states the retired `substrate.api` rule (5-15). |
| `substrate/src/substrate/cli/_common.py` | `cli/common.py` (exit codes, console, `_load_attr`, failure summary, event format, tailing, 24-178); config loader and `_defaults` (193-231) to `substrate-ui/command_line/configuration.py` | move, card B17. The bundled-registry load (22, 39-56) is deleted with the registry (card B18). |
| `substrate/src/substrate/cli/_daemon.py` | `substrate-ui/command_line/daemon_client.py`: the program's command-line client of the daemon | move (ruling 8). It names `daemon.sock` and the daemon's routes. |
| `substrate/src/substrate/cli/builder.py` | `substrate-ui/command_line/builder.py`: `builder` verb | move (ruling 8). |
| `substrate/src/substrate/cli/bundle.py` | `substrate-ui/command_line/bundle.py`: `bundle` verb over orchestration's bundles | move (ruling 8). Imports `session.templates` (11-12). |
| `substrate/src/substrate/cli/chat.py` | `substrate-ui/command_line/chat_stream.py` (76-189) and `command_line/chat.py` (190-510): `chat` verb | move (ruling 8). Its stream also stops at the first `RunFinalised` (161-163); the daemon plan's Follower card owns that. |
| `substrate/src/substrate/cli/conformance.py` | `cli/conformance.py` | move. |
| `substrate/src/substrate/cli/daemon.py` | `substrate-ui/command_line/daemon.py`: `daemon` verb | move (ruling 8). |
| `substrate/src/substrate/cli/demo.py` | none | delete, card B18. It runs and replays bundled names (11, 31) that leave the package; examples run with `substrate run --topology-module`. |
| `substrate/src/substrate/cli/handoff.py` | `substrate-ui/command_line/handoff.py`: `handoff` verb over orchestration's handoff measure | move (ruling 8). |
| `substrate/src/substrate/cli/inspect.py` | `cli/inspect.py` | move; imports `record_views.*` after B12. |
| `substrate/src/substrate/cli/install.py` | `cli/install.py` | move; the two messages naming `demo replay code_review` (83, 98) change in B18. |
| `substrate/src/substrate/cli/interpreter.py` | `substrate-ui/daemon/process/interpreter_environment.py`: the packaged interpreter's home | move (ruling 8, section 6 item 9). |
| `substrate/src/substrate/cli/language.py` | `substrate-ui/command_line/language.py`: `language` verb over orchestration's language view | move (ruling 8). |
| `substrate/src/substrate/cli/narrate.py` | `cli/narrate.py` | move. |
| `substrate/src/substrate/cli/replay.py` | `cli/replay.py` | move. |
| `substrate/src/substrate/cli/resume.py` | `cli/resume.py` | move. |
| `substrate/src/substrate/cli/run.py` | `cli/run.py` | move; `--topology NAME` (34) goes with the registry (card B18). |
| `substrate/src/substrate/cli/score.py` | `examples/conversation/score.py` | move. It scores the conversation grader's events (13-14). Master ruling 8 sends it here. |
| `substrate/src/substrate/cli/session.py` | `substrate-ui/command_line/session.py`: `session` verb | move (ruling 8). |
| `substrate/src/substrate/cli/stats.py` | `cli/statistics.py` | move, renamed to a full word; the verb stays `stats`. |
| `substrate/src/substrate/cli/tail.py` | `cli/tail.py` | rewrite, card B8. `--follow` stops at the first `RunFinalised` (72). |
| `substrate/src/substrate/cli/topology.py` | none | delete, card B18 (section 6 item 1). It lists the bundled registry (9, 24). |
| `substrate/src/substrate/cli/validate.py` | `cli/validate.py` | move. |
| `substrate/src/substrate/composition.py` | `composition.py`, which also takes `Embedded` from `kernel/producer.py:64-103` | move, card B4. Docstring states which nesting it is (card B15). |
| `substrate/src/substrate/conformance/__init__.py` | `conformance/__init__.py` | move. |
| `substrate/src/substrate/conformance/conformance.py` | `conformance/result.py` (`Status`, `CheckResult`, `ConformanceReport`, lines 70-119: the result every check returns), `conformance/report.py` (`_CHECKS`, `run_conformance`, 647-697), `conformance/run_checks.py` (fixtures and checks 1-9, 121-419), `conformance/record_checks.py` (checks 10-17, 421-644) | move, card B13. 702 lines; every check moves unchanged. Amended 2026-12-11: the result types take a module of their own, because the checks import them and `report.py` imports the checks; with both in `report.py` the move is an import cycle (sprint 94's builder, from `tests/kernel/test_composition.py:387`). |
| `substrate/src/substrate/conformance/conformance_perf.py` | `conformance/performance.py` | move, card B13. |
| `substrate/src/substrate/joins.py` | `joins.py` | move. |
| `substrate/src/substrate/kernel/__init__.py` | `kernel/__init__.py` | move. |
| `substrate/src/substrate/kernel/bus.py` | `kernel/bus.py`; `build_envelope` (98-117) to `kernel/envelope.py`; `_SubscriptionIndex` (120-174) to `kernel/subscription_index.py`; `_eval_triggers` and `_quarantine` with the firing fields (234-243, 634-768) to `kernel/firing.py`; input resolution (431-568) to `kernel/producer_input.py` | move, cards B2, B5. 777 lines. `_Emission` and `_Lifecycle` (82-95) stay; they are the inbox's message types. |
| `substrate/src/substrate/kernel/constants.py` | limits (25-41, 54-55) stay in `kernel/constants.py`; kinds and enums (43-139, 183-201) to `kernel/kinds.py`; NewTypes and name helpers (141-172) to `kernel/names.py`; `substrate_home` (204-222) to `home.py` | move, card B1. |
| `substrate/src/substrate/kernel/encoding.py` | `kernel/encoding.py` | move. |
| `substrate/src/substrate/kernel/errors.py` | lines 1-108 stay; `on_failure` (111-150) to `failure.py` | move, card B3. The comment naming `RateLimitedResponder` (120) is rewritten in the same card. |
| `substrate/src/substrate/kernel/event.py` | lifecycle and manifest structs (71-309) to `kernel/lifecycle.py`; envelope types (324-416) to `kernel/envelope.py`; model types (419-471) to the agent library | move, cards B2, B6. |
| `substrate/src/substrate/kernel/log/__init__.py` | `kernel/log/__init__.py` | move. |
| `substrate/src/substrate/kernel/log/blobstore.py` | `kernel/log/blobstore.py` | move. |
| `substrate/src/substrate/kernel/log/framing.py` | `kernel/log/framing.py` | move. |
| `substrate/src/substrate/kernel/log/inputs.py` | `kernel/log/inputs.py` | move. |
| `substrate/src/substrate/kernel/log/live.py` | `kernel/log/live.py` | rewrite, card B8. `follow` returns on the first `RUN_FINALISED` (109-119). |
| `substrate/src/substrate/kernel/log/locking.py` | `kernel/log/locking.py` | move. |
| `substrate/src/substrate/kernel/log/read_model.py` | `kernel/log/read_model.py` | rewrite, card B9. `topology()` reads the first `RunStarted` only (169-193). |
| `substrate/src/substrate/kernel/log/record.py` | `kernel/log/record_writer.py` (fsync policies, `RecordWriter`, 45-248) and `kernel/log/record_reader.py` (251-623) | move, card B7. 633 lines. |
| `substrate/src/substrate/kernel/log/sidecar.py` | `kernel/log/sidecar.py` | move. |
| `substrate/src/substrate/kernel/predicate.py` | `kernel/trigger.py` | move: `Predicate[E]` joins its only user (card B15). |
| `substrate/src/substrate/kernel/producer.py` | `Producer`, `Body`, `ContextBody` stay; `Embedded` (64-103) to `composition.py` | move, card B4. Removes the kernel's import of `substrate.composition` (89). The lowering (`kernel/topology.py:164, 355-357`) dispatches on `kernel.protocols.EmbeddedShape`, not on `Embedded`. |
| `substrate/src/substrate/kernel/protocols.py` | `kernel/protocols.py`; `Responder` (49-65) to the agent library | rewrite of names, card B15 (`Producer` and `View` Protocols become `ProducerShape`, `ViewShape`); the move of `Responder` is card B6. |
| `substrate/src/substrate/kernel/route.py` | `kernel/route.py` | move. |
| `substrate/src/substrate/kernel/runtime.py` | `kernel/runtime.py`; `append_at_rest` and `RecordNotAtRestError` (801-888) to `kernel/external_event.py`; `_manifest` (537-624) to `kernel/run_manifest.py`; `_consult_termination`, `_fail_stuck_quiescent`, `_try_record_kernel_error` (393-449, 632-694) to `kernel/run_finalisation.py`; `_bootstrap` and `_resume_bootstrap` (452-535) to `kernel/run_start.py`; `RunResult`, `current_record_root` (84-125) to `kernel/run_result.py` | move, card B11; rewrite, cards B9, B10 (resume on a finalised record). 903 lines. |
| `substrate/src/substrate/kernel/supervisor.py` | `kernel/supervisor.py` | move. |
| `substrate/src/substrate/kernel/termination.py` | `kernel/termination.py`, which also takes `quiescence` from `termination.py:76-87` | move, card B4. Removes `kernel/topology.py:256`'s import of `substrate.termination`. |
| `substrate/src/substrate/kernel/topology.py` | registration records (27-129) to `kernel/registration.py`; `Initial`, `Fragment`, `Topology` and lowering (149-415) stay; the name registry (132-146) and the unused `_always_pred` re-export (163) are deleted | move, card B12; delete, card B18. |
| `substrate/src/substrate/kernel/trigger.py` | `kernel/trigger.py` | move; the `Predicate` re-export (223) goes, card B15. |
| `substrate/src/substrate/kernel/view.py` | `View` stays; `kind_buffer` (32-43) to `views.py` | move, card B4. Removes the kernel's import of `substrate.views` (36). |
| `substrate/src/substrate/language/__init__.py` | `language/__init__.py` | move (ruling 3: the folder stays). |
| `substrate/src/substrate/language/catalog.py` | `language/catalog/__init__.py` (`Family`, `Measure`, `CATALOG`, `LSM_MIN_WORDS`), `catalog/form.py` (size through readability, 80-386), `catalog/lexicon.py` (word lists, padding, LIWC, 387-740), `catalog/relation.py` (741-813); `Group`, the group argument and `RELATION_LANES` (20-26, 817-825) to substrate-ui `orchestration/language/` | move, card L1; split, card L2. 865 lines. |
| `substrate/src/substrate/language/drift.py` | `language/drift.py`; `WATCHED` (45-62) to substrate-ui `orchestration/language/` | move, card L2. |
| `substrate/src/substrate/language/lexicon.py` | `language/lexicon.py` | move. |
| `substrate/src/substrate/language/measures.py` | `language/measures.py` | move. |
| `substrate/src/substrate/language/profile.py` | `language/profile.py` | move. |
| `substrate/src/substrate/language/relation.py` | `language/relation.py` | move. |
| `substrate/src/substrate/language/text.py` | `language/text.py` | move. |
| `substrate/src/substrate/language/token_count.py` | agent library: the prompt's token count, with `language/tokenizers/` | move, card B6. It counts a prompt's tokens for the history window (lines 3-16). |
| `substrate/src/substrate/predicates.py` | `predicates.py` | move. |
| `substrate/src/substrate/record.py` | `record_views/graph.py` (94-348), `record_views/provenance.py` (397-468 with `Divergence`/`FrameDiff` left out), `record_views/divergence.py` (359-395, 471-777), `record_views/narration.py` (787-1007) | move, card B14. 1,056 lines. The `attach` re-export (80) and the method binding onto `Record` (1017-1024) are deleted: no caller outside `record.py` uses either (grep). |
| `substrate/src/substrate/replay.py` | `replay.py` | rewrite, card B9 (a record of several runs: `complete` and the ceiling per run, lines 87-95, 162-181). |
| `substrate/src/substrate/termination.py` | `termination.py`; `quiescence` (76-87) to `kernel/termination.py` | move, card B4. |
| `substrate/src/substrate/testing.py` | `testing.py` | move. |
| `substrate/src/substrate/topologies/__init__.py` | `examples/ci_configurations.py` (the example factories, lines 63-89, 171-212 minus the application and session rows); application factories (95-160) to substrate-ui `orchestration/applications/`; `session`, `daily` and the lazy `session.ci` import (51-57, 163-167, 197-211) to substrate-ui orchestration; the registry functions (219-247) deleted | rewrite, card E1. |
| `substrate/src/substrate/topologies/_shared/__init__.py` | `examples/conversation/__init__.py` | move. |
| `substrate/src/substrate/topologies/_shared/conversation.py` | `examples/conversation/engine.py` | move. |
| `substrate/src/substrate/topologies/_shared/instruments/__init__.py` | `examples/conversation/instruments/__init__.py` | move. The instruments are Producers fired per turn in a conversation (`conversation.py:127-155`), not research tools. |
| `substrate/src/substrate/topologies/_shared/instruments/common_ground.py` | `examples/conversation/instruments/common_ground.py` | move. |
| `substrate/src/substrate/topologies/_shared/instruments/grader.py` | `examples/conversation/instruments/grader.py` | move. |
| `substrate/src/substrate/topologies/_shared/instruments/repair.py` | `examples/conversation/instruments/repair.py` | move. |
| `substrate/src/substrate/topologies/_shared/instruments/scoring.py` | `examples/conversation/instruments/scoring.py` | move. |
| `substrate/src/substrate/topologies/adversarial_pair/__init__.py` | `examples/adversarial_pair.py` | move. |
| `substrate/src/substrate/topologies/applications/__init__.py` | substrate-ui `orchestration/applications/__init__.py` | move (ruling 2). |
| `substrate/src/substrate/topologies/applications/best_of_n_verified.py` | substrate-ui `orchestration/applications/best_of_n_verified.py` | move (ruling 2). Imports `kernel.errors.on_failure` (27); it imports `substrate.on_failure` after B3. |
| `substrate/src/substrate/topologies/applications/fanout_review.py` | substrate-ui `orchestration/applications/fanout_review.py` | move (ruling 2). Composes `code_review_topology` whole (25, 122). |
| `substrate/src/substrate/topologies/applications/research_sweep.py` | substrate-ui `orchestration/applications/research_sweep.py` | move (ruling 2). |
| `substrate/src/substrate/topologies/best_of_n/__init__.py` | `agents/patterns/best_of_n/__init__.py` | move (ruling 1). `seeder_factory` and `select_first_judge_factory` (60-92) duplicate the body twins (143-176) and have no caller (grep); deleted, card E4. |
| `substrate/src/substrate/topologies/best_of_n/contracts.py` | `agents/patterns/best_of_n/contracts.py` | move (ruling 1). |
| `substrate/src/substrate/topologies/code_evolution/__init__.py` | `examples/code_evolution.py` | move. |
| `substrate/src/substrate/topologies/code_review/__init__.py` | `agents/patterns/code_review.py` | move (ruling 1; section 6 item 2: the whole module is built on, not only its roles). |
| `substrate/src/substrate/topologies/coding_flow/__init__.py` | `agents/patterns/coding_flow/__init__.py` | move (section 6 item 2: research `assay/coding.py:35-41` builds on it). |
| `substrate/src/substrate/topologies/coding_flow/gate.py` | `agents/patterns/coding_flow/gate.py` | rewrite, card E2: `_gate_env` (125-141) imports `cli.interpreter`. |
| `substrate/src/substrate/topologies/coding_flow/task.py` | `agents/patterns/coding_flow/task.py` | move. |
| `substrate/src/substrate/topologies/debate/__init__.py` | `examples/debate.py` | move. |
| `substrate/src/substrate/topologies/game_of_life/__init__.py` | `examples/game_of_life.py` | move. |
| `substrate/src/substrate/topologies/intel_asymmetry/__init__.py` | `examples/intel_asymmetry.py` | move. |
| `substrate/src/substrate/topologies/natural_conversation/__init__.py` | `examples/natural_conversation.py` | move. |
| `substrate/src/substrate/topologies/pair_coding/__init__.py` | `examples/pair_coding.py` | move. This is the chunked demo registered as `pair_coding_chunked` (`topologies/__init__.py:178`), not ruling 2's session composite. |
| `substrate/src/substrate/topologies/prisoners_dilemma/__init__.py` | `examples/prisoners_dilemma.py` | move. |
| `substrate/src/substrate/topologies/r1_ensemble/__init__.py` | `examples/spec_references/ensemble.py` | move. |
| `substrate/src/substrate/topologies/r1_ensemble_declared/__init__.py` | none | delete, card E4. Its own docstring (lines 15-16) says it is the stage-3 copy beside `r1_ensemble`, which is now itself a declaration (`r1_ensemble/__init__.py:17-22`); its two tests retarget `r1_ensemble`. |
| `substrate/src/substrate/topologies/r2_pipeline/__init__.py` | `examples/spec_references/pipeline.py` | move. |
| `substrate/src/substrate/topologies/r3_codesynth/__init__.py` | `examples/spec_references/codesynth.py` | move. |
| `substrate/src/substrate/topologies/recursive_decomposition/__init__.py` | `examples/recursive_decomposition.py` | move. |
| `substrate/src/substrate/topologies/swebench_solver/__init__.py` | `research/swebench/solver/__init__.py` | move. |
| `substrate/src/substrate/topologies/swebench_solver/applier.py` | `research/swebench/solver/applier.py` | move. |
| `substrate/src/substrate/topologies/swebench_solver/assemble.py` | `research/swebench/solver/assemble.py` | move. |
| `substrate/src/substrate/topologies/swebench_solver/bundled.py` | `research/swebench/solver/ci_configuration.py` | move. Renamed: it is the CI configuration, and nothing bundles it after B18. `ci` and `cli` are kept as terms (section 3, C5). |
| `substrate/src/substrate/topologies/swebench_solver/firewall.py` | `research/swebench/solver/firewall.py` | move; SPDX header added (line 1 has none). |
| `substrate/src/substrate/topologies/swebench_solver/localize.py` | `research/swebench/solver/localize.py` | move. |
| `substrate/src/substrate/topologies/swebench_solver/localize_elements.py` | `research/swebench/solver/localize_elements.py` | move. No caller outside its test (grep); card R4 decides keep or delete. |
| `substrate/src/substrate/topologies/swebench_solver/records.py` | `research/swebench/solver/records.py` | move. |
| `substrate/src/substrate/topologies/swebench_solver/repair.py` | `research/swebench/solver/repair.py` | move. |
| `substrate/src/substrate/topologies/swebench_solver/repro_base_validate.py` | `research/swebench/solver/reproduction_validation.py` | move, renamed to full words. No caller outside its test; card R4. |
| `substrate/src/substrate/topologies/swebench_solver/reproduction.py` | `research/swebench/solver/reproduction.py` | move. No product caller; card R4. |
| `substrate/src/substrate/topologies/swebench_solver/select.py` | `research/swebench/solver/select.py` | move. No caller outside its test; card R4. |
| `substrate/src/substrate/topologies/swebench_solver/select_docker.py` | `research/swebench/solver/docker_test_runner.py` | move, renamed for its noun (`DockerTestRunner`, line 155). |
| `substrate/src/substrate/topologies/swebench_solver/select_exec.py` | `research/swebench/solver/select_execution.py` | move, renamed to full words. |
| `substrate/src/substrate/topologies/swebench_solver/select_regression.py` | `research/swebench/solver/select_regression.py` | move. |
| `substrate/src/substrate/topologies/walkthrough/__init__.py` | `examples/spec_references/walkthrough.py` | move. |
| `substrate/src/substrate/views.py` | `views.py`, which also takes `kind_buffer` from `kernel/view.py:32-43` | move, card B4. |

Rows mapped: 139 of 139.

### 2a. `substrate/scripts/`

The coverage inventory leaves out `substrate/scripts/` (review finding 6). Its 40 files were read in full, start to end, for this section; `_deprecated/` (3 files) is the master plan's deprecated set and is not mapped here. A script is placed by what it runs, not by the folder it sits in: a script that drives research code is research, one that drives a session or an application is the program's, one that builds the measures' data or runs the gates stays. Callers outside the folder: tests import `scripts.assay_swebench_confirmatory` (`tests/assay/test_confirmatory_runner_exception_scope.py:89, 108`, `test_log_projection_oracle_producer_failed.py:163`) and `scripts.gen_parked_session_record` (`tests/session/test_parked_session_resumes_under_converted_session.py:25`); `Dockerfile.arena` runs `scripts/run_tool_agent.py`; `.github/workflows/ci.yml:75` and `scripts/ci_local.sh:46` run `check_deprecated_preserved.sh`; substrate-ui's `.pre-commit-config.yaml:37` runs `../substrate/scripts/check_status_literals.sh`.

Until a script's own card runs, the card that moves a module it imports changes that import in the same commit: B1 (`kernel.constants` names), B7 (`kernel.log.record.read_record`, 13 scripts), B14 (`substrate.record`). The agent library keeps its old packages as import paths until A25 (agent library plan, A25), so A26 and R6 rewrite the `substrate.models`, `substrate.tools` and `substrate.topologies.tool_loop` imports before A25 deletes them.

| Path | Goes to | Move / rewrite / delete, and why |
|---|---|---|
| `substrate/scripts/agency_assay.py` | `substrate/research/scripts/agency_assay.py` | move, card R6: scores tool-loop trajectories with `score_agency` (28-38), which agent library A23 sends to `research/assay/agency.py`; imports become `substrate.agents` and `research.assay.agency` |
| `substrate/scripts/agent_arena.py` | `substrate/scripts/agent_arena.py` | stays: runs the `substrate-arena` image (`Dockerfile.arena`) over the tool loop; imports nothing from the package |
| `substrate/scripts/assay_container_run.py` | `substrate/research/scripts/assay_container_run.py` | move, card R6: `assay.swebench`, `swebench_agent`, `swebench_solver.firewall` (15-18) are research |
| `substrate/scripts/assay_container_smoke.py` | `substrate/research/scripts/assay_container_smoke.py` | move, card R6: `ContainerWorkspace` (8) is research |
| `substrate/scripts/assay_host_run.py` | `substrate/research/scripts/assay_host_run.py` | move, card R6 (16-19) |
| `substrate/scripts/assay_length_drift.py` | `substrate-ui/scripts/assay_length_drift.py` | move, card S1: drives `session_topology` and `SessionConfig` (35-36, 72-91), the program's session; research may not import orchestration (C9). Reads and writes `substrate/process/runs/assays/` by argument (`--out`, 120) |
| `substrate/scripts/assay_length_drift_report.py` | `substrate-ui/scripts/assay_length_drift_report.py` | move, card S1: the tables for `assay_length_drift.py`'s output (3-7); standard library only, kept beside the script that writes its input |
| `substrate/scripts/assay_matrix_run.py` | `substrate/research/scripts/assay_matrix_run.py` | move, card R6 (18-22) |
| `substrate/scripts/assay_repair_topology_verify.py` | `substrate/research/scripts/assay_repair_topology_verify.py` | move, card R6 (17-21); the function-local `read_record` import (46) becomes the public name |
| `substrate/scripts/assay_swebench_confirmatory.py` | `substrate/research/swebench/confirmatory.py` (the classifier `_classify_cell_error`, `_reason_from_detail`, the row shape `_row`, `_shape_row`, the arm builder `_build_arms_for_mode`, the cases sidecar, 111-163, 227-517); `substrate/research/scripts/assay_swebench_confirmatory.py` (environment, pre-pull, pre-flight, `_run`, `main`, 165-196, 520-849) | move, card R6: 849 lines, over 500 (C5). The three tests that import it as `scripts.assay_swebench_confirmatory` import `research.swebench.confirmatory`; their moves are substrate tests part 1, M4 |
| `substrate/scripts/assay_swebench_run.py` | `substrate/research/scripts/assay_swebench_run.py` | move, card R6 (20-25) |
| `substrate/scripts/assay_watchdog.py` | `substrate/research/scripts/assay_watchdog.py` | move, card R6: watches the confirmatory runner; its process pattern `python scripts/assay_swebench_confirmatory` (60) names the new path |
| `substrate/scripts/assay_workspace_gate.py` | `substrate/research/scripts/assay_workspace_gate.py` | move, card R6 (17-18) |
| `substrate/scripts/bench_coding.py` | `substrate/research/scripts/bench_coding.py` | move, card R6: the coding A/B over `assay.coding` and the problem bank (37-44); `assay.stats` (150) becomes `research.assay.statistics` |
| `substrate/scripts/build_lexicon_kobak.py` | `substrate/scripts/build_lexicon_kobak.py` | stays: builds `language/lexicons/kobak_style_2024*.toml` (ruling 3 keeps the measures); standard library only |
| `substrate/scripts/build_lexicon_liwc2007.py` | `substrate/scripts/build_lexicon_liwc2007.py` | stays: builds `language/lexicons/liwc2007.toml` |
| `substrate/scripts/build_syllables_cmudict.py` | `substrate/scripts/build_syllables_cmudict.py` | stays: builds `language/lexicons/syllables_cmudict.tsv.gz` |
| `substrate/scripts/check_deprecated_preserved.sh` | `substrate/scripts/check_deprecated_preserved.sh` | stays. It fails any commit that deletes a file under `_deprecated/` (43-53); the master plan deletes 93. The delete commit needs the recorded decision and `SUBSTRATE_ALLOW_DEPRECATED_DELETION=1` the script names (21-25, 30-33): a request to the master plan |
| `substrate/scripts/check_status_literals.sh` | `substrate/scripts/check_status_literals.sh` | stays: one gate both repositories' hooks run |
| `substrate/scripts/ci_local.sh` | `substrate/scripts/ci_local.sh` | stays: the local CI stack; `lint-imports` (31) runs C1, C2, C10 once B18 lands |
| `substrate/scripts/ci_local_ubuntu.sh` | `substrate/scripts/ci_local_ubuntu.sh` | stays |
| `substrate/scripts/diff_regenerated_records.py` | `substrate/scripts/diff_regenerated_records.py` | rewrite, card E1: today it proves one field (`initial_producers`, sprint 461) over the bundled registry (40, 120-131), which B18 deletes; it becomes E1's gate, comparing each regenerated example record with its committed form through `all_divergences` and expecting none |
| `substrate/scripts/eval_agent_models.py` | `substrate/scripts/eval_agent_models.py` | rewrite, card agent library A26: a tool-loop diagnostic (24-28); `FULL_SUITE` goes in A7, so it calls `file_and_shell_suite(workdir)` |
| `substrate/scripts/flask_solve.py` | `substrate/research/scripts/flask_solve.py` | move, card R6: the solver applier and pipeline (18, 114-118) |
| `substrate/scripts/gen_parked_session_record.py` | `substrate-ui/scripts/gen_parked_session_record.py` | move, card substrate tests 1-M6: builds the parked `session_topology` record (33-43); its fixture `tests/golden/parked_session.record/` moves with it to `substrate-ui/tests/orchestration/fixtures/parked_session.record/`, byte for byte (it is never regenerated, 18-20) |
| `substrate/scripts/gen_topology_records.py` | `substrate/scripts/gen_topology_records.py` | rewrite, card E1: reads the bundled registry and writes under `src/substrate/topologies` (22-24, 38-43); it reads `examples/ci_configurations.py` and `research/swebench/solver/ci_configuration.py` and writes each record beside its example |
| `substrate/scripts/gen_walkthrough_records.py` | `substrate/scripts/gen_walkthrough_records.py` | rewrite, card E1: imports the three spec references and `DeterministicResponder` (22-25) |
| `substrate/scripts/language_crosscheck_textstat.py` | `substrate/scripts/language_crosscheck_textstat.py` | stays: measures only (23-24) |
| `substrate/scripts/language_drift_table.py` | `substrate/scripts/language_drift_table.py` | stays: `DriftParams`, `detect` stay in `language/drift.py` after L2 (27) |
| `substrate/scripts/language_window_minimums.py` | `substrate/scripts/language_window_minimums.py` | stays: measures only (32-34) |
| `substrate/scripts/power_sim.py` | `substrate/research/scripts/power_sim.py` | move, card R6: `assay.stats` (25) becomes `research.assay.statistics` |
| `substrate/scripts/probe_provider_rate_limit.py` | `substrate/scripts/probe_provider_rate_limit.py` | stays: an HTTP probe of the provider, `httpx` only; it reads its environment at import (73-84), so nothing may import it |
| `substrate/scripts/run_best_of_n_verified.py` | `substrate-ui/scripts/run_best_of_n_verified.py` | move, card S1: runs an application (28), ruling 2; the closing hint `../substrate-ui/server.py` (61) becomes `server.py` |
| `substrate/scripts/run_fanout_review.py` | `substrate-ui/scripts/run_fanout_review.py` | move, card S1 (26-27, 66) |
| `substrate/scripts/run_research_sweep.py` | `substrate-ui/scripts/run_research_sweep.py` | move, card S1 (27, 66) |
| `substrate/scripts/run_tool_agent.py` | `substrate/scripts/run_tool_agent.py` | rewrite, card agent library A26: the tool loop's runnable (`Dockerfile.arena` entrypoint). `--delegate` (50-66, 119-123) imports `substrate.session.delegate.make_delegate` (32), the program's delegation; the flag is removed here and a delegating run is the program's (`substrate-ui`'s `chat`) |
| `substrate/scripts/smoke_container_arm_n5.py` | `substrate/research/scripts/smoke_container_arm_n5.py` | move, card R6: runs the confirmatory runner as `-m scripts.assay_swebench_confirmatory` (93), which becomes the research script's path |
| `substrate/scripts/smoke_shim_under_load.py` | `substrate/research/scripts/smoke_shim_under_load.py` | move, card R6: same runner call (142) |
| `substrate/scripts/solve_instance.py` | `substrate/research/scripts/solve_instance.py` | move, card R6 (26-32) |
| `substrate/scripts/summarize_wire_check.py` | `substrate/research/scripts/summarize_wire_check.py` | move, card R6: reads a confirmatory cells file; standard library only |

Rows: 40 for 40 files: 17 to `research/scripts/`, 6 to `substrate-ui/scripts/`, 5 rewritten in place, 12 unchanged. None is deleted.

### 2b. Data beside the code

Data files carry no import, so no check finds them when their code moves. Each folder below has one home and one card; a folder whose home another plan owns names that plan's card, or is a request (section 5).

| Folder | Today | Home | Card |
|---|---|---|---|
| guidance bundles | `src/substrate/session/bundles/{harness,standard,standard-low,standard-medium}/` (16 files) | `substrate-ui/orchestration/bundles/`, beside `bundles/bundles.py` | orchestration O-14 (its row for `session/bundles.py`: "shipped `bundles/` folder with it") |
| application bundles and manifests | `src/substrate/topologies/applications/*.bundle/` (16 files), `*.manifest.toml` (5) | `substrate-ui/orchestration/applications/manifests/` | building blocks E1 moves them with the application code; orchestration's `applications/catalog.py` scans that folder |
| bundle templates | `src/substrate/session/templates/bundles/*.tmpl.md` (6), `templates/config.toml` | `substrate-ui/orchestration/bundles/templates/`, beside `bundles/template.py` | orchestration O-14 (request: its rows move `interpolate.py` and delete `templates/__init__.py` but name no home for the seven data files) |
| role prompts | `src/substrate/session/prompts/*.md` (6) | `substrate-ui/orchestration/prompts/roles/`, read by `prompts/roles.py` | orchestration O-14 (request: its row moves `roles.py` and names no home for the six prompts) |
| skills | `src/substrate/session/skills/{dellm,dellm-small}/SKILL.md` | `substrate-ui/orchestration/skills/` | orchestration O-14, with `skills.py` |
| review styles | `src/substrate/session/runs/review_styles/` (4) | `substrate-ui/orchestration/session_runs/review_styles/` | orchestration O-14, with `review.py` |
| lexicons | `src/substrate/language/lexicons/` (10 and `licences/`) | stays (ruling 3) | none; rebuilt by the three `build_*` scripts in 2a |
| tokenizer | `src/substrate/language/tokenizers/` (`claude-tokenizer.json`, `LICENSE`) | `src/substrate/agents/tokenizers/` | B6 with agent library A1 |
| SWE-bench timeouts | `src/substrate/assay/swebench_timeouts.json` | `research/swebench/swebench_timeouts.json` | R1 |
| example records | `src/substrate/topologies/{adversarial_pair,code_review,debate,game_of_life,game_of_life_glider,intel_asymmetry,natural_conversation,natural_conversation_bare,pair_coding,prisoners_dilemma,recursive_decomposition,tool_loop}/records/ci_mode.record/` | `examples/<example>/records/ci_mode.record/`; `tool_loop` to `examples/tool_loop/records/` | E1; `tool_loop` with agent library A8 |
| research record | `src/substrate/topologies/swebench_repair/records/ci_mode.record/` | `research/swebench/solver/records/ci_mode.record/` | R1 |
| application records | `src/substrate/topologies/{best_of_n_verified,fanout_review,research_sweep}/records/ci_mode.record/` | `substrate-ui/orchestration/applications/records/<name>/` | E1 moves them; orchestration regenerates them (request) |
| session records | `src/substrate/session/records/ci_mode.record/`, `src/substrate/topologies/daily/records/ci_mode.record/` | `substrate-ui/tests/fixtures/` with `session_ci_topology.py` | orchestration's `session/ci.py` row (O-27) |
| examples README | `src/substrate/topologies/README.md` | `examples/README.md` | E1 |
| golden fixtures | `tests/golden/` (`heads/`, seven name maps, `parked_session.record/`) | with their tests | substrate tests part 2 (name maps, `heads/`), part 1 M6 (`parked_session.record/`) |
| walkthrough records | `docs/walkthroughs/records/{r1,r2,r3,r3-inner}/` | stays | E1 rewrites their generator only |
| emitted vocabulary | `substrate/process/signals/` (`0.1`-`0.7`, `current.json`) | stays | B9 writes `0.8.json`, `0.8-rationale.md`, relinks `current.json` |
| generated vocabulary outputs | substrate-ui `web/vm/signals.gen.ts`, `electron/signals.gen.ts`, `web/vm/{envelope_kinds,statuses,language_measures}.gen.ts`, written by `signals_gen.py` and `gen_kinds.py` | `web/vocabulary/*.gen.ts`; `electron/signals.gen.ts` stays | controller card 1 moves the web outputs; test harness 2f F14 renames the generators (`scripts/generate_signals.py`). L1 and L2's byte-identity gate reads `web/vocabulary/language_measures.gen.ts` once controller card 1 has run |
| package marker | `src/substrate/py.typed` | stays | none |

## 3. The checks that hold the target

Run from `substrate/`. C1, C2 and C10 replace `pyproject.toml:173-250`, whose layers name `session`, `topologies`, `assay`, `tools`, `models` and whose `ignore_imports` carry seven edges.

**C1. Layers inside the package** (`uv run lint-imports`):

```toml
[[tool.importlinter.contracts]]
name = "building blocks: each unit imports only units below it"
type = "layers"
layers = [
  "substrate.cli",
  "substrate.conformance | substrate.testing",
  "substrate.record_views | substrate.replay",
  "substrate.composition | substrate.joins | substrate.predicates | substrate.termination | substrate.views | substrate.failure | substrate.home | substrate.assay_format",
  "substrate.kernel",
]
ignore_imports = []
```

`substrate.testing` sits one layer above the record Views because the frame pin (substrate tests 1-P3) compares frames with `record_views.divergence.all_divergences` and `frame_sort_key` (`tests/_characterization_361.py:41-42`); as `|` siblings import-linter would forbid that import.

**C2. The building blocks import nothing above them** (`uv run lint-imports`):

```toml
[[tool.importlinter.contracts]]
name = "building blocks import no agent library, measure, example or research"
type = "forbidden"
source_modules = ["substrate.kernel", "substrate.composition", "substrate.joins",
  "substrate.predicates", "substrate.termination", "substrate.views", "substrate.failure",
  "substrate.home", "substrate.assay_format", "substrate.replay", "substrate.testing",
  "substrate.record_views", "substrate.conformance", "substrate.cli"]
forbidden_modules = ["substrate.agents", "substrate.language", "examples", "research"]
```

**C3. No model vocabulary and no program vocabulary below the agent library:**

```sh
! grep -rnE 'ModelRequest|ModelResponse|ModelUsage|Responder|substrate-ui|server\.py|daemon|SessionRegistry|session_registry|tool_loop' \
    src/substrate --include='*.py' --exclude-dir=agents --exclude-dir=language
```

**C4. No string or path load outside the CLI's `path.py:attr` loader:**

```sh
test "$(grep -rlE 'spec_from_file_location|import_module\(|__import__\(' src/substrate \
    --include='*.py' --exclude-dir=agents)" = "src/substrate/cli/common.py"
```

**C5. Size, width, names:**

```sh
uv run python ../substrate-ui/scripts/check_file_size.py src/substrate examples research
uv run ruff check --select E501 src/substrate examples research
! find src/substrate examples research -name '*.py' | grep -E '(^|[/_])(exec|repro|perf|cfg|util|stats)(\.py|_|/|$)|/_common\.py$'
```

Two abbreviations are kept as terms, because each is the name its reader uses: `cli` (the package of command-line verbs) and `ci` (continuous integration, in `ci_configurations.py` and `ci_configuration.py`). `check_names.py` takes them from an accepted-terms list, not by omission from this grep.

**C6. `testing.py` is imported only by tests:**

```sh
! grep -rnE 'substrate\.testing|from \.+testing import' src/substrate examples research \
    --include='*.py' | grep -v '^src/substrate/testing.py'
```

**C7. The wheel holds the building blocks, the measures and the agent library only:**

```sh
uv build --wheel && ! unzip -l dist/substrate_kernel-*.whl \
  | grep -E 'substrate/(topologies|assay|session|cli/(chat|daemon|session|builder|bundle|handoff|language|demo|topology|score))'
```

**C8. `docs/api.md` names every public name and no other:**

```sh
uv run python -c "import re,substrate; doc=open('docs/api.md').read(); \
names=set(re.findall(r'^### \`(\w+)\`', doc, re.M)); \
assert names==set(substrate.__all__), sorted(names ^ set(substrate.__all__))"
```

**C9. Examples and research use public names only:**

```sh
! grep -rnE 'from substrate\.(kernel|record_views|conformance|cli)|import substrate\.(kernel|record_views)|from substrate(\.\w+)*\._' examples research
```

**C10. The kernel imports nothing else in the package (master §7):**

```toml
[[tool.importlinter.contracts]]
name = "kernel is closed"
type = "forbidden"
source_modules = ["substrate.kernel"]
forbidden_modules = ["substrate.composition", "substrate.views", "substrate.termination",
  "substrate.joins", "substrate.predicates", "substrate.replay", "substrate.record_views",
  "substrate.failure", "substrate.home", "substrate.assay_format", "substrate.cli",
  "substrate.conformance", "substrate.language", "substrate.agents"]
allow_indirect_imports = false
```

**C11. Nothing imports the folders beside the package, and no old path survives:**

```sh
! git ls-files -z -- 'src/substrate/*.py' | xargs -0 grep -nE '^(from|import) (examples|research)\b'
! (cd ../substrate-ui && git ls-files -z -- '*.py' ':!:_deprecated/*' \
    | xargs -0 grep -nE '^(from|import) (examples|research)\b')
! git ls-files -z -- 'src/substrate/*.py' 'examples/*.py' 'research/*.py' 'scripts/*.py' \
    | xargs -0 grep -nE 'substrate\.(topologies|assay|session)\b'
! git ls-files -z -- 'scripts/*.py' 'research/scripts/*.py' \
    | xargs -0 grep -nE 'substrate\.(models|tools|record|kernel\.log\.record)\b|import (scripts|substrate\.session)'
```

**C12. A record of several runs is followed and read whole (B8, B9):**

```sh
uv run pytest tests/kernel/test_record_runs.py -q
```

The C11 greps read the files git tracks (`git ls-files`), not the working tree, so build output that git ignores (`dist-electron/`, `build/`, `runs/`, `node_modules/`) cannot fail them (review finding HW-5). Files a card creates are tracked once the card stages them, which it does before running its checks.

## 4. The cards

Cards run in the order below, with one exception: the moves B11, B12 and B14 and the consolidation B10 run before the defect B9, so B9 rewrites code already in `run_start.py`, `external_event.py` and `record_views/`, edits one `ExternalEvent` path instead of four, and every move stays a pure move (master §9.2, principle 4). Each card has one owner of data. Every card passes `uv run pytest`, the contracts of master §7 and the checks it names. C10 runs enforcing from B4, which removes the kernel's last upward import; C1 and C2 run in report mode until B18, while the old contract still has to pass.

Stages (master §8 and the card list). Stage 3: B1-B16 with V1 before B9, R5; B6 is one card with agent library A1 (master §8 stage 3, "model types out of the kernel, in the same commit as agent library A1"). Stage 4: L1, E2-E5, R1-R4, R6. Stage 5: L2 (once orchestration's `language/` home exists), E1, S1 and B18 (orchestration's applications and the `session` registration). Stage 6: B17 (the daemon's verbs). Each card that runs after stage 3 waits for the home it moves into.

**Kernel fields first**

- **B1. `kernel/constants.py` into `constants.py`, `kinds.py`, `names.py`, and `home.py`.** Move. Owners: the limits; the kind vocabulary; the naming rule; the per-user root. `substrate_home` is no kernel decision: its users are CLI verbs, session code, agent tools and example fixtures (grep: `cli/_common.py:199`, `cli/bundle.py:25`, `tools/background.py:160`, `topologies/__init__.py:103`, six `session/` modules). Gate: `uv run pytest tests/kernel`, C5.
- **B2. `kernel/event.py` into `lifecycle.py` and `envelope.py`; `build_envelope` joins `envelope.py`.** Move. Owners: the lifecycle vocabulary; the frame. `LIFECYCLE_STRUCT_BY_KIND` moves with the structs. Gate: `tests/kernel/test_lifecycle_structs_366.py`, `tests/kernel/test_vocabulary_parity_394.py`, and `substrate replay --level 2` on every committed `ci_mode.record` gives identical output.
- **B3. `on_failure` leaves `kernel/errors.py` for `failure.py`.** Move, with the comment at `errors.py:120` rewritten to name no model. Callers: `applications/best_of_n_verified.py:27`, `applications/research_sweep.py:41`, `coding_flow/__init__.py:40`. Gate: those topologies' tests; C3.
- **B4. The kernel stops importing upward.** Move of three definitions. `kind_buffer` (`kernel/view.py:32-43`) to `views.py`; `Embedded` (`kernel/producer.py:64-103`) to `composition.py`, with an `EmbeddedShape` protocol in `kernel/protocols.py` (`export_map`, `start()`) that `Embedded` satisfies, so the lowering at `kernel/topology.py:164, 355-357` dispatches on the shape and imports nothing from `composition`; `quiescence` (`termination.py:76-87`) to `kernel/termination.py`, which `kernel/topology.py:310` then calls without a function-local import. The three `ignore_imports` rows go. Gate: C10; conformance checks 7 and 5.
- **B5. `kernel/bus.py` splits: `subscription_index.py` and `firing.py`.** Move. `firing.py` constructs and owns the six firing fields (built today in `Bus.__init__`, `bus.py:234-243`) and `_eval_triggers`/`_quarantine` (634-768); the Bus calls `firing.evaluate(event, ctx)` in step 5 and reads `firing.quarantined_count` for the writer-stats sample (345), never the set. Input resolution (431-568) moves to `producer_input.py`. The Bus keeps admission and the cycle. Spec: technical §6.2 (the six steps), §6.5, §10. Gate: conformance checks 1, 2, 8, 17; `tests/kernel/test_subscription_index_370.py`, `tests/kernel/test_liveness.py` (no `test_bus*.py` exists); check 14 (bus bytes identical with diagnostics on and off).
- **B6. The model types leave the kernel; one card with agent library A1.** Move. B6 and A1 both write `kernel/event.py` and `kernel/protocols.py`, and either alone fails CI: B6 alone deletes `ModelUsage` before it has a home, A1 alone leaves two definitions. So they are one card, run and merged once, named B6; the agent-library plan's A1 text is this card's agent-library half, and its card-list row is a pointer that needs B6 and writes nothing. The card writes A1's targets (`agents/model_call.py`, `agents/token_count.py`, `agents/tokenizers/`, `models/models.py`'s imports) as well as the kernel side. `ModelUsage`, `ModelRequest`, `ModelResponse` (`event.py:419-471`), `Responder` (`protocols.py:49-65`) and `language/token_count.py` with `language/tokenizers/` go to the modules the agent-library plan names. Gate: C3, C2, agent library A1's gates (`tests/models/test_respond_to_adapters_396.py`, its check 2).
- **B7. `kernel/log/record.py` into `record_writer.py` and `record_reader.py`.** Move. The writer owns segment files and `manifest.json`; the reader writes only the hot segment's truncation in `recover_open_segment` and `recover_and_read`. Gate: conformance check 16; C5.

**Defects of the record of runs (ruling 6). Each card's failing test lands first. B10 runs after B11, B12 and B14; B9 runs after B10 and V1.**

- **B8. Defect: following a record ends at the first `RunFinalised`.** Rewrite of `kernel/log/live.py:109-119` and `cli/tail.py:69-75`. `follow()` takes `until: Callable[[dict], bool] | None` and never stops on a kind by default; `LiveRecord` reports `runs_seen` and the last frame's kind. Nothing in a record says no further run will start: a per-run record has no lock (`kernel/log/locking.py:7-8`; `runtime.py:255` locks only when persistent), so the end of following is the caller's decision. `substrate tail --follow` stops on Ctrl-C, or with `--until-finalised` at the next `RunFinalised`. Spec: kernel RUN-BOUNDARY as ruling 6 restates it (`RunFinalised` ends a run); vocabulary RUN-BOUNDARY; first synthesis defect 2, in part: this card fixes `follow()` and `substrate tail`. The daemon's by-path stream does not call `follow()`; it loops over `read_new()` and breaks on `RUN_FINALISED` itself (`daemon/sessions/routes_events.py:53-67`), and daemon DM19 fixes that. Gate: a new test writes two runs to one record and a follower started before the first receives every frame of both; `tests/kernel/test_attach.py` and `tests/record/test_blob_claim_check_095.py`, the two tests that call `follow` (no `test_live*.py` exists); `tests/cli/test_cli.py` for `tail`.
- **V1. The emitted vocabulary 0.8: `RunStarted.previous_run_id`.** Vocabulary card (kit hard rule 2: a typed proposal, its ratification on the grounds, a version and a record, before the code). Writes `substrate/process/signals/0.8.json` (0.7's kinds with `RunStarted.previous_run_id: str | None`, absent on a record's first run), `0.8-rationale.md` (the proposal, kind "field added to an existing kind", ratified on ruling 6), relinks `current.json` to `0.8.json`, appends the proposal to `proposals.json`, and records the decision as an `agent-resolved` entry in substrate-ui's `BLACKBOARD.md` (substrate has none). 0.8 because `process/signals/` already holds `0.5.json` to `0.7.json`, declaration-only bumps that left the stamp at 0.4 (`kernel/constants.py:43-52`). Committed records: every committed record or pin that a test compares with a fresh run is regenerated in B9's commit, because the comparison includes `config.vocab_version` (`constants.py:49-50`: "it changes only in a record-regeneration stage"; `diff_regenerated_records.py:13`). Those are `scripts/gen_topology_records.py`'s outputs, checked by `scripts/diff_regenerated_records.py` against the base commit, and the ten frame pins under `tests/fixtures/characterization/` (`resume.frames.json:12` holds `"vocab_version": "0.4"`), rewritten under the pin's regenerate flag; in both, the diff shows only `vocab_version` and fields already excluded. Every committed record that is only read (`tests/golden/parked_session.record` and the other stored records replay reads) keeps stamp 0.4 and is not regenerated; replay level 2 reads each unchanged, which is what shows that 0.4 records stay readable. The card changes no code. Gate: `0.8.json` parses and differs from `0.7.json` only in `RunStarted`; `current.json` resolves to it; the BLACKBOARD entry exists.
- **B9. Defect: `Runtime.resume` on a finalised record appends after `RunFinalised`.** Runs after V1, B10, B11 and B14, and after the gates and tests that pin today's behaviour land red: test harness 2d D12 (`session_prompt_once_across_restart.ts:94`) and 2a T2A-11 (`graph_model_lane_on_resume.ts`), each in `harness/gate_index.ts`'s `known_failing` with expiry B9, and substrate tests 1-X5 (`test_append_at_rest_k340.py:122-131`, `xfail(strict=True)`) (master §8 stage 3, ruling 22). This card's commit removes D12's and T2A-11's `known_failing` entries and X5's markers. Test harness 2d D13 is folded in (master ruling 21): this commit also rewrites the header of `harness/shakeout/resume_ended_session.ts` (lines 9-13), which names `server.py _with_session_end_threshold` and the resume past `SessionEnded`, to state the behaviour; that gate's assertions pass before and after. Rewrite in `kernel/run_start.py` (from `runtime.py:489-535`), `kernel/external_event.py` (from `runtime.py:801-888`), `kernel/log/read_model.py`, `replay.py`, `record_views/graph.py`, `record_views/narration.py`. Resume on a record whose last frame is `RunFinalised` appends a `RunStarted` (a new `run_id`, the same manifest, `previous_run_id` naming the run before) and then the `ExternalEvent`; `append_at_rest` on a finalised record writes the same `RunStarted`, the event and a pause, so the record ends at rest (today it raises, `runtime.py:852-858`). `Record.runs()` returns each run's frame span; `topology()`, `run_graph`, `narration_summary`, replay's `complete` and its ceiling read per run. The new run's kind counts and started/ended totals start at zero: today's resume restores them from the whole record (`runtime.py:497-500`), and a `threshold_count` policy reading an earlier run's counts would finalise the new run at once (master ruling 6). This adds a `RunStarted` field: a change to the emitted vocabulary, ratified and recorded by V1 before this code lands. That vocabulary is substrate's, not substrate-ui's: `VOCAB_VERSION` (`kernel/constants.py:43-52`, `kernel/kinds.py` after B1) names `substrate/process/signals/current.json`, whose series already holds `0.5.json` to `0.7.json` (declaration-only bumps that left the stamp at 0.4). The bump is therefore 0.4 to 0.8: V1 writes `substrate/process/signals/0.8.json` and `0.8-rationale.md` and relinks `current.json`; this card sets `VOCAB_VERSION = "0.8"`, the stamp that emits it. substrate-ui's `web/vocabulary/signals/versions/` (today `web/vm/signals/versions/`, at 0.86 per `signals_gen.py:8`) declares no `RunStarted` payload and is not written by this card. Committed records follow V1's rule: the golden-master records and the ten frame pins are regenerated in this commit; `tests/record/test_topology_manifest_461.py:144`, which asserts the stamp `"0.4"`, asserts `"0.8"`; every record that is only read keeps stamp 0.4, and the gate below proves replay reads them unchanged. Spec: ruling 6; RUN-BOUNDARY; AT-REST APPEND (`runtime.py:808-829`). Gate: conformance check 6 on a two-run record; a new test that a `threshold_count` run started after `RunFinalised` does not finalise before its own threshold; new tests for `run_graph` and `narration_summary` on two runs; replay level 2 on every committed record unchanged.
- **B10. `ExternalEvent` and its one check.** New type plus a move, after B11 and B14 and before B9, so B9 changes one append path, not four (review BB-6). It changes no behaviour: `append_at_rest` on a finalised record still raises until B9. `kernel/external_event.py` holds `ExternalEvent(event, entry: Literal["resume", "inject", "at_rest"])`, its validation (not reserved, canonical) and `append_at_rest`. `Runtime.resume` (`runtime.py:220-226`), `_resume_bootstrap` (528-535), `inject_event` (783-798) and `append_at_rest` (830-840) each build one; four copies of the check become one. The frame on disk does not change. Spec: vocabulary v0.4 AT-REST APPEND. Gate: the existing `append_at_rest` and `inject_event` tests, and a new test that the three entry points write byte-identical frames for one event.

**Kernel functions**

- **B11. `kernel/runtime.py` under 500 lines.** Move. `_manifest` (537-624) to `run_manifest.py`; the finalisation paths (393-449, 632-694) to `run_finalisation.py`, whose functions return the decision and payload for the Runtime to write; `_bootstrap` and `_resume_bootstrap` (452-535) to `run_start.py`, which returns the restored sequence, counts and `run_id` for the Bus and Runtime to write; `append_at_rest` (801-888) to `external_event.py`; `RunResult` and `current_record_root` (84-125) to `run_result.py`. The card does not close until `check_file_size.py` passes on `runtime.py`. Comments naming the daemon, `SessionRegistry`, `runs/hold.py` and `tool_loop` (146-150, 700-713, 716-718) are rewritten to state the contract only. Gate: conformance checks 5, 9, 14, 16; C3; C5.
- **B12. `kernel/topology.py` into `registration.py` and `topology.py`.** Move. Gate: `substrate validate --topology-module` on every example; C5.

**Names and Views**

- **B13. `conformance/conformance.py` into three; `conformance_perf.py` renamed.** Move. Gate: `substrate conformance` prints the same seventeen lines with the same statuses.
- **B14. `record.py` into `record_views/`.** Move; the `attach` re-export (80) and the method binding (1017-1024) are deleted. Gate: `substrate inspect`, `narrate` and `replay --diff` on the committed records print identical stdout before and after.
- **B14a. `assay_format.py`.** Move, ruling 5. From `assay/cells.py`: `read_meta`, `read_rows`, `read_cases_sidecar`, `provenance_status`, `CODING_ASSAY_KIND`, `SWEBENCH_ASSAY_KIND`; from `assay/oracle.py`: `Verdict`; from `assay/swebench.py`: the `REASON_*` constants and `classify_reason_string`; from `assay/run.py`: `CellSource`. The research imports them from here; `report.py:34` no longer imports SWE-bench. Gate: `tests/assay/test_assay_cells.py`; the report of a stored cells file is byte-identical.
- **B15. One name per noun.** Rewrite of names only. `kernel/predicate.py` merges into `kernel/trigger.py`. The `Producer` and `View` Protocols (`protocols.py:23-46, 68-84`) become `ProducerShape` and `ViewShape`; the `Predicate` re-export (`trigger.py:223`) goes; `composition.py`'s docstring says it provides an inner run inside a Producer, as against a sibling record linked by a parent pointer. Spec: `GLOSSARY-2026-12-10-kernel-nouns.md`. Gate: `uv run pyright src/substrate`; C8 after B16.

**The public surface**

- **B16. Write the public API.** Rewrite of `__init__.py` and a new `docs/api.md`. `__all__`: the nine nouns as the glossary names them, `ExternalEvent`, `Runtime`, `RunResult`, `TerminationPolicy`, `Decision`, the standard Views and `kind_buffer`, `Join`, `completed`, the termination recipes, `Embedded`, `EmbeddedInput`, `embedded_substrate`, `on_failure`, `substrate_home`, `replay`, `assert_replayable`, the record Views, `read_record`, `attach`, `Record`, and the error types. Spec: README; synthesis 13. Gate: C8, C9.

**The CLI (ruling 8)**

- **B17. The program's verbs leave.** Move. Importer outside the package: `research/assay/coding.py` imports `own_interpreter_env` from `cli.interpreter`; before the move it takes the environment as a parameter, as `run_swebench_one` does (sprint 129). The program's verbs go to substrate-ui's command line, `command_line/` (daemon plan, section 1, "The program's command line"): `_daemon.py` to `command_line/daemon_client.py`, `_common.py:193-231` to `command_line/configuration.py`, `chat.py` split into `command_line/chat_stream.py` (76-189) and `command_line/chat.py` (190-510), and `builder`, `bundle`, `daemon`, `handoff`, `language`, `session` to `command_line/<verb>.py`; `interpreter.py` to `daemon/process/interpreter_environment.py`, the packaged interpreter's home, which `server.py` calls at boot; `score` to `examples/conversation/score.py`. `cli/_common.py` becomes `cli/common.py`. `cli/__init__.py` drops the bare-`substrate`-runs-`chat` default (36-37). Order: the receiving plans have homes first. Gate: `substrate --help` lists `conformance`, `inspect`, `install`, `narrate`, `replay`, `resume`, `run`, `stats`, `tail`, `validate` and no other; C7. Runs in stage 6. Amended 2026-12-13: built since this text was written: the verbs (B19), the bare-`substrate` default (`cli/__init__.py` has none), and the `score` row (`examples/conversation/score.py` and `examples/tests/conversation/test_score_command.py`, `58bb7b0e`; `substrate --help` already lists the ten verbs). Remaining: `cli/interpreter.py` moves to `daemon/process/interpreter_environment.py`, so the card needs orchestration O-36 (which renames `daemon/app_state.py`, an importer of `own_interpreter_env`) and daemon DM0 (which makes `daemon/process/`); `substrate_boundary.py`, `tests/test_language_in_child_722.py` and three substrate tests (`tests/agents/patterns/test_coding_gate_python_home.py`, `tests/command_line/test_python_home.py`, `tests/support/python_home.py`) import it and follow, the gate test building its environment mapping itself; and `cli/_common.py` becomes `cli/common.py`. Gate: `git grep -nP 'cli[./]interpreter'` prints nothing in either repository.
- **B19. The program's verbs leave for `command_line/` (added 2026-12-12; stage 5, after orchestration O-1, before O-35).** `cli/bundle.py`, `handoff.py`, `language.py` and `chat.py` import the session package, which leaves substrate in orchestration O-35, so the verbs go first. This card takes B17's rows for `builder`, `bundle`, `chat`, `daemon`, `handoff`, `language`, `session`, `_daemon.py` and the config loader, with their tests, to the modules of the daemon plan's table "The program's command line". None of them needs a daemon card. B17 keeps `interpreter.py`, `score` and the rename of `_common.py`, in stage 6. Move. Gate: `substrate --help` lists no program verb; `python -m command_line --help` lists all seven; the verbs' tests with the same ids.
- **B20. Every name in the building blocks, the examples, the research and substrate's scripts is a full word (rename; stage 6, after orchestration O-16 and B17; added 2026-12-13, moved 2026-12-13, sprint 234).** No card after B17 moves a file of the building blocks, so the layer is renamed here and not after orchestration O-38. `python3 scripts/check_names.py --count substrate/src/substrate/` and the same over `substrate/research`, `substrate/scripts` and `substrate/examples` print the names `names.json` allows. Each becomes a full word with its callers, in `substrate-ui` too, in the same commit; the entries leave `scripts/baselines/entries/building-blocks-B20.json`. Gate: `check_names.py` names none of those paths; the conformance checks; `uv run pytest`.
- **B18. The name registry goes.** Delete. `register_topology`, `get_topology`, `_REGISTRY` (`kernel/topology.py:132-146`), `run --topology NAME` and `resume --topology NAME` (`cli/run.py:34`, `cli/resume.py:34`), `cli/demo.py`, `cli/topology.py`. A topology is named by `--topology-module path.py:attr`. Then C1, C2, C10 replace the old contract and run enforcing. Depends on section 6 item 1 being settled. Gate: C1-C4, C10, C11.

**Text measures (ruling 3)**

- **L1. `language/catalog.py` splits by family.** Move. Gate: the generated `web/vocabulary/language_measures.gen.ts` (moved from `web/vm/` by controller card 1, stage 2) is byte-identical; C5.
- **L2. The program's choices leave the measures.** Move. `Group` (`catalog.py:20-26`), each entry's group, `RELATION_LANES` (817-825) and `drift.WATCHED` (`drift.py:45-62`) go to substrate-ui `orchestration/language/`, which joins them to `CATALOG` by measure name. The explanations that name a setting (`catalog.py` lines 97, 125, 306, 335, 345, 355, 395, 414, 442, 470, 517, 527, 545, 709) move with the group as the language view's text; the measure keeps a setting-free sentence. Gate: the generated TypeScript is byte-identical after orchestration's generator joins the two; C11.

**Examples**

- **E1. The examples leave the package.** Runs with B18, B17's `score` row and substrate tests 1-M5 as one sprint (210): `cli/demo.py`, `topology.py`, `_common.py` and `score.py` import what this card moves, and the package may not import `examples/`. Move. Every row to `examples/`; `records/` folders move beside their example. `examples/ci_configurations.py` holds the zero-argument factories that regenerate the committed records. Gate: `scripts/gen_topology_records.py`, rewritten here, regenerates every committed example record from `examples/ci_configurations.py` beside its example, and `scripts/diff_regenerated_records.py`, rewritten here, reports no divergence between each regenerated record and its committed form at the base commit; C11. Byte identity is not the gate: a fresh run mints a new `run_id`, new instance ULIDs and new `t` values (`diff_regenerated_records.py:21-22`), so the comparison is the golden master's (`all_divergences` with those fields excluded). The same commit rewrites `scripts/gen_walkthrough_records.py:22-25` to import the spec references from `examples/spec_references/` and `DeterministicResponder` from `substrate.agents`; its records stay at `docs/walkthroughs/records/`. The application, `session` and `daily` records are not this generator's after E1: orchestration generates them (section 2b).
- **E2. Defect: a pattern imports the program's interpreter helper.** Rewrite of `coding_flow/gate.py:125-141`. `run_gate` takes `environment: Mapping[str, str] | None`; `_gate_env` builds PATH from the running interpreter only. The daemon passes `own_interpreter_env()` when it runs a gate. Gate: `tests/topologies/test_coding_flow*.py`; C3.
- **E3. Tests of the building blocks stop building examples.** Order dependency on the substrate-tests plan. After E1 no test under `tests/kernel` or `tests/library` imports `examples` or `research`. Gate: `! grep -rnE '^(from|import) (examples|research)' tests/kernel tests/library`.
- **E4. Duplicates go.** Delete `topologies/r1_ensemble_declared/` (its tests retarget `examples/spec_references/ensemble.py`) and `best_of_n.seeder_factory`, `best_of_n.select_first_judge_factory` (no caller). Gate: `tests/kernel/test_typed_topology_365.py` on the retargeted import.

**Research**

- **R1. The research leaves the package.** Move. Every row to `research/`, with `swebench_timeouts.json`. Docstrings citing `substrate.api` and `substrate.models` (`assay/__init__.py:11-13`, `oracle.py:29`) are rewritten; SPDX headers added to `solve_and_grade.py` and `firewall.py`. Gate: `uv run pytest tests/research`; C9; C11.
- **R2. Defect: `assay/swebench.py` imports the program's interpreter helper** (line 42, used at 453). Rewrite: `run_swebench_one` takes `environment`, default `os.environ`. Gate: the SWE-bench harness unit tests.
- **R3. The research files over 500 lines split**, each along the cuts in section 2: `swebench.py`, `coding_problems.py`, `report.py`, `swebench_suite.py`. Move. Gate: C5; `research/assay` report of a stored cells file byte-identical; `coding_problem_bank()` returns the same list in the same order.
- **R4. Defect: dead research code.** Delete `_repair_and_grade_topology_from_payload` (`swebench_suite.py:390-430`; no caller, and it passes `instance_id=run_id` at 420). Decide keep or delete for the retired SELECT path whose only callers are tests: `select.py`, `select_exec.select_exec_validate_factory`, `reproduction.py`, `repro_base_validate.py`, `localize_elements.py` (`swebench_suite.py:293-300` records the path as retired). Gate: `uv run pytest tests/research`.
- **R5. Defect: the container workspace hands unquoted paths to a shell.** Rewrite of `swebench/container.py:110` (`cat {relpath}`) and `121` (`mkdir -p $(dirname {relpath})`) to `shlex.quote`. A model-chosen path with a space or `;` runs as shell. Gate: a new test with a path containing `; touch x` reads nothing and creates no file.
- **R6. The research scripts leave `scripts/`.** Move, stage 4 after R1 and R3. The 17 rows of section 2a marked R6 go to `research/scripts/`, each import rewritten to `research.*` and `substrate.agents`; `assay_swebench_confirmatory.py` splits along its row into `research/swebench/confirmatory.py` and the script, and the three tests that import it follow in the same commit; the two smoke scripts and the watchdog name the new path. Gate: C5 and C11 on `research/scripts`; `uv run pytest` on the three confirmatory tests; `python research/scripts/assay_swebench_confirmatory.py report` on a stored cells file prints the same report.
- **S1. The program's scripts leave for substrate-ui.** (Done in sprints 201 and 206; checked 2026-12-13.) Move, stage 5, after orchestration's applications (E1) and the session package (O-14) exist. `assay_length_drift.py`, `assay_length_drift_report.py`, `run_best_of_n_verified.py`, `run_fanout_review.py`, `run_research_sweep.py` to `substrate-ui/scripts/`, importing `orchestration.*`. Gate: `--help` on each exits 0; C11.

## 5. What this layer needs from other layers

1. **Agent library: homes before B6** for `ModelUsage`, `ModelRequest`, `ModelResponse`, `Responder`, the token count and its tokenizer file, and `substrate/agents/patterns/` for `best_of_n`, `code_review`, `coding_flow` (ruling 1, section 6 item 2).
2. **Orchestration: before E1 and B17** a registration of `session`, `daily` and the CI session; homes for the `bundle`, `handoff`, `language` verbs; `orchestration/applications/` for the three applications and their CI factories (ruling 2), with `session/application_registry.py`'s string load of `substrate.topologies.applications` replaced by an import; `orchestration/language/` for `Group`, `RELATION_LANES` and `WATCHED` before L2.
3. **Daemon: before B17** homes for `_daemon`, `builder`, `chat`, `daemon`, `session`, `interpreter` and the config loader; the daemon's follow route waits on B8. The daemon passes the gate's and the harness's environment after E2 and R2.
4. **Orchestration: the ended-session rule after B9 and B10.** A save into an ended session is an `ExternalEvent` that starts a new run (orchestration O-18); the registry's resume of an ended session gets a new run, not an append after `RunFinalised`.
5. **The seam: after B16** substrate-ui imports public names only; `assay.cells` readers come from `substrate.assay_format`.
6. **substrate's tests: their moves** follow these files (tests of `assay`, `topologies`, the program's verbs), and E3.
7. **The vocabulary: a ratified 0.8 emitted vocabulary** in `substrate/process/signals/` with `RunStarted.previous_run_id`, written by this layer's card V1 before B9 (0.5 to 0.7 already exist in that series).

8. **Orchestration: homes for the session data and the application records** (section 2b): the seven template files and the six role prompts have no home in its rows; it regenerates the application, `session` and `daily` records after E1; S1's five scripts import `orchestration.*`.
9. **Master: the `_deprecated/` deletions trip `scripts/check_deprecated_preserved.sh`** (`.github/workflows/ci.yml:75`, `scripts/ci_local.sh:46`). The delete card needs the decision recorded and `SUBSTRATE_ALLOW_DEPRECATED_DELETION=1` for that commit, as the script's lines 21-25 require.

## 6. Contradictions between the full read and the master plan

Master section 6 now holds nineteen rulings and settles this plan's earlier items: the registry, `topology` and `demo` (ruling 8), patterns (ruling 1), the program's measures (ruling 3), the report the research writes (ruling 5), `previous_run_id` and `until=` (rulings 6, 10), B4 (ruling 9 and section 8 stage 3), the interpreter helper and `substrate_home` (ruling 8). No conflict is live.

1. **Settled: ruling 8 now sends `score` to the examples.** `cli/score.py:13-14` imports `score_grades` and `select_scoring_rule` from the conversation instruments, which go to `examples/conversation/instruments/`; ruling 8 now names `examples/conversation/score.py`, as B17 and the mapping row do. B17's `score` row is unblocked.

**E5. Move: the topology patterns into `substrate/src/substrate/agents/patterns/` (master ruling 1).** Stage 4, after agent library A2 creates the package. `best_of_n` with a `Verdict` of its own (today keyed on `coding_flow.Verdict`, `test_joins_449.py:17-18`), `code_review` whole (`fanout_review.py:25, 122-131` composes it) and `coding_flow` with its gate and task (`assay/coding.py:35-41`, `code_evolution/__init__.py:70-71`). Callers in examples, research and orchestration follow in the same commit. Checks: substrate tests 2-R1's pattern tests; contract C10. Added from the card index, which found no card for ruling 1.
