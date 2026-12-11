# 11. The seam between substrate and substrate-ui, as it is used

*Boundary research, part B, 2026-12-10, worktree `modular-refactor`. Paths are relative to `substrate-ui/`. `kernel:` means `../substrate/src/substrate/`.*

*Read: `substrate_boundary.py` in full; the import lines of every daemon module; `kernel: cli/_daemon.py` 1–30; `cli/daemon.py` 15–30; `session/structs.py` 150–165; `session/vocabulary.py` 135–150. The rest comes from grep counts, which are given as counts. Not read: the bodies of `session/registry.py`, `daemon/sessions/build.py` past its tool table, `kernel: cli/chat.py`, `topologies/tool_loop/substrate_tools.py` past its header, and the 65 test files that import the boundary.*

## The seam is one file

`substrate_boundary.py` (342 lines) is the only place substrate-ui imports substrate. Its docstring says: "Every substrate name substrate-ui uses is re-exported here under today's spelling, so a later substrate rename changes this file and no other" (lines 1–7, sprint 540). A grep finds no `from substrate` or `import substrate` line anywhere else in `daemon/`, `server.py`, `language_child.py`, `scripts/`, `tests/` or `harness/`. The file pins no version. It imports whatever substrate the kernel's environment holds (`uv run --project ../substrate`).

The boundary has 99 importers:

| Where | Files |
|---|---|
| `daemon/` | 24 |
| `server.py` | 1 |
| `language_child.py` | 1 |
| `scripts/` | 4 |
| `tests/` | 65 |
| `harness/` (Python inside TypeScript strings) | 5 |

The file also stands in for a module substrate retired. `api` is a `SimpleNamespace` "that stands in for the retired `substrate.api` facade" (lines ~196–260). Twelve daemon modules read substrate through `api.*`.

## What crosses it, by noun

**Kernel nouns.** `Runtime`, `Producer`, `Topology`, `Initial`, `Trigger`, `Ctx`, `PerEvent`, `View`, `ViewName`, `Subscription`, the termination recipes (`pause_await_input`, `quiescence`, `any_of`, `all_completed`, `threshold_count`), lifecycle constants, `ProducerCancelled`, and the errors. The daemon uses few of these directly. Most of them serve `scripts/gen_kinds.py`, the tests, and the wrapper that builds a session topology.

**Record and its projections.** `read_record`, `read_last_envelope`, `attach`, `topology_graph`, `run_graph`, `narrate`, `narration_summary`, `explain_producer`, `trace_ancestry`, `first_divergence`, `RecordNotAtRestError`, all through `api`. This is the read side of the kernel, and it is the cleanest part of the seam.

**The session package.** This is the largest group by far:

- `SessionRegistry`, `SessionManifest`, `SessionStatus` and six exceptions;
- `session_topology` with `SessionConfig`;
- 12 session event structs (`UserMessage`, `FileWritten`, `SessionEndRequested`, …);
- the vocabulary of controls (`Control`, `LengthPosition`, `TonePosition`, `HandoffPosition`, `HANDOFF_TEXTS`, `Attachment`);
- guidance (`guidance_bundle`, `guidance_level`, `LEVEL_BUNDLES`, `classify`);
- roles, skills and transcripts (`resolve_role_prompt`, `make_skill_tool`, `resolve_driver_context`, `DriverContextCache`);
- delegation (`make_delegate`, `prefix_context_slice`);
- the workspace (`session.workspace`) and the session's runs (`build`, `review`, `hold`);
- the language view.

The daemon calls 26 distinct `SessionRegistry` methods. The most called is `get`, 17 times. Others include `create`, `turn_sync`, `try_enqueue_turn`, `dequeue_turn`, `interrupt`, `append_event`, `descendants`, `list_children`, `register_on_session_end`, `boot_scan`, and nine `set_*` setters (grep of `registry.<name>(` in `daemon/` and `server.py`).

**Topologies and applications.** The application registry gives `load_manifests` and `spec_to_wire`. Four applications are named one by one: `fanout_review_topology`, `best_of_n_verified_topology`, `research_sweep_topology` and `pair_coding_application`, each built in `daemon/runs/applications.py:29–114`. The bundled demo records come through `bundled.names()` and `bundled.record_path()` (`daemon/runs/records.py:66`, `84`; `server.py:112`). From `tool_loop` come `tool_loop_topology`, `INJECTED_EVENT_KINDS` and `DEFAULT_ROLES`.

**Tools.** `full_suite`, `Tool`, `TaskTable` and `TaskStatus`. The six substrate tools that let a model run and list things are `make_run_topology`, `make_run_topology_poll`, `make_list_records`, `make_list_sessions`, `make_list_topologies` and `make_list_applications`. The daemon wires them into each session in `daemon/sessions/build.py:50`, `109–145`. `App.tasks` is substrate's `TaskTable` (`daemon/app_state.py:19`, `32`).

**Models and drivers.** `CliResponder`, `OllamaResponder`, `DeterministicResponder`, `ModelRequest`, `ModelResponse`, `ModelUsage`, `DriverParamKey`, `ollama_base_url` and `SUBSTRATE_MCP_SERVER`.

**CLI.** Three things:

- `substrate.cli._daemon` as `daemon_client`, a module whose own docstring calls it "CLI-internal (leading underscore in the file name)" (`kernel: cli/_daemon.py:14`);
- `own_interpreter_env` and `release_python_home`;
- `assay.cells` (`read_meta`, `read_rows`, `report_from_cells`).

## What the UI only serves

Read by what it does, most of substrate-ui's daemon is a shell around substrate's session package:

- **Sessions.** `SessionRegistry` owns sessions: their manifests, name index, locks, turn queue, status, children and records. The daemon's session routes parse HTTP, call one registry method, and answer.
- **Building a session.** The session topology is substrate's `session_topology`. The daemon assembles its inputs in `daemon/sessions/build.py`, which chooses the tool suite, wires `make_delegate` to the registry, adds the six substrate tools, and adds the skill tool. That assembly is how a session is defined, and it lives in the UI repository.
- **Applications.** The four applications are substrate topologies. The daemon holds a table of builders that turn HTTP inputs into each topology's keyword arguments (`daemon/runs/applications.py:101–102`). That table is per-topology knowledge, kept outside the topology it describes.
- **Background tasks.** `TaskTable` is substrate's. The daemon holds one instance in `App` and serves it on `/tasks`.

So the harness (sessions, tools, delegation, applications) is substrate code. The daemon turns it into HTTP and adds the workspace routes, the CLI sign-in, the trace and the process machinery.

## Where the UI reaches past the public surface

1. **Private names re-exported.** The boundary re-exports `_record_state` and `_scan_record_status` from `session/registry.py` (`substrate_boundary.py:110–113`, listed in `__all__` at 288–289). Only tests use them: `tests/test_session_registry_first_turn_uses_run.py:41`, `149`. `daemon/runs/routes_topology.py:179` copies `_scan_record_status`'s rules in prose: "Status comes from the record's tail by the rules `_scan_record_status` uses at boot". So the daemon reimplements a private registry rule.
2. **Registry internals read by tests.**
   - `app.registry._queue_depths` (`tests/test_server_session_queue_cap.py:121`, `123`);
   - `reg._turn_threading_locks` (`tests/test_quit_clocks_519.py:79`, `tests/test_quit_queued_turn_699.py:70`).
3. **A CLI-internal module used as a library.** `daemon_client` comes from `substrate.cli._daemon`. The daemon hands it to `make_run_topology` and `make_run_topology_poll` (`daemon/sessions/build.py:119–120`), and `server.py` reads the default address from it.
4. **A facade rebuilt.** The `api` namespace keeps alive a substrate module that substrate removed.
5. **Monkeypatching.** Six test lines patch substrate names through the boundary. One example is `monkeypatch.setattr(substrate_boundary, "session_topology", capture)` (`tests/test_session_tool_suite_composition_228.py:68`). A patch on the boundary module reaches only callers that read the name through that module, which is plan rule 5's warning about re-exports.

## Which way knowledge flows

Both ways. Substrate knows about substrate-ui in four places:

1. **substrate's CLI launches substrate-ui's server.**
   - `kernel: cli/daemon.py:23` reads `[daemon] server_path`, "the absolute path to `substrate-ui/server.py` the CLI auto-launches".
   - `cli/_daemon.py:16` says "The daemon is a substrate-ui-side process".
   - `substrate chat` and `builder` auto-start it (`cli/_daemon.py:10–11`).

   The kernel package's own CLI therefore depends at run time on the UI repository.
2. **substrate's tools call the daemon.** `make_run_topology` takes "an object whose methods match `substrate._daemon`'s wire client" (`kernel: topologies/tool_loop/substrate_tools.py:17–20`). When a model runs a topology from inside a session, the call goes out of substrate, over HTTP to the daemon in substrate-ui, and back into substrate.
3. **The session vocabulary carries UI events.**
   - `FileWritten` is "a file a view wrote… The daemon writes it" (`kernel: session/structs.py:157`), tagged "editor shared item 0(d)".
   - `Attachment` cites "substrate-ui design D94" and lists a chip's kinds and label ("cart.ts 85–89") (`kernel: session/vocabulary.py:141`).

   Three substrate comments cite a substrate-ui design item or editor item by number.
4. **Other mentions.** substrate's source names substrate-ui 21 times and "pane" 7 times:
   - `session/delegate.py:6`, "a pane a person can write to";
   - `assay/cells.py:158`, "a substrate-ui pane would render".

   Thirty `.py` files under substrate mention "daemon", including `kernel/runtime.py` and `session/config.py`.

## Size, for scale

Lines of Python under `kernel: src/substrate/`, by package:

| Package | Lines |
|---|---|
| `kernel/` | 5,598 |
| `session/` | 11,449 |
| `topologies/` | 9,534 |
| `assay/` | 6,225 |
| `cli/` | 2,640 |
| `language/` | 2,321 |
| `models/` | 1,808 |
| `tools/` | 1,626 |
| `conformance/` | 844 |
| top-level modules (`record.py`, `views.py`, `composition.py`, …) | 2,099 |

The building blocks are the kernel plus the top-level modules: 7,697 lines, about 17% of the package. The session harness and the topologies are 21,000 lines, nearly half of it.

## Facts the synthesis needs

1. The seam is one file, `substrate_boundary.py`, with 99 importers and no version pin. The daemon's use is dominated by the session package: 26 registry methods, 12 event structs, the controls vocabulary, delegation, tools and skills.
2. The harness (sessions, the session topology, tools, delegation, applications, background tasks) is substrate code. The daemon serves it over HTTP and assembles each session's tools in `daemon/sessions/build.py`, so the definition of a session is split across the two repositories.
3. substrate-ui reaches past the public surface in four ways: private registry names (`_record_state`, `_scan_record_status`, `_queue_depths`, `_turn_threading_locks`), a CLI-internal module used as a library (`cli._daemon`), a rebuilt facade (`api`), and boundary-level monkeypatching.
4. Knowledge flows both ways:
   - substrate's CLI launches `substrate-ui/server.py`;
   - substrate's `run_topology` tool calls the daemon over HTTP;
   - substrate's session vocabulary defines UI events (`FileWritten` "a file a view wrote", `Attachment` from "substrate-ui design D94").

   The run-time loop is substrate → substrate-ui daemon → substrate.
5. The kernel's building blocks are about 17% of substrate's Python. Sessions and topologies are about 47%.
