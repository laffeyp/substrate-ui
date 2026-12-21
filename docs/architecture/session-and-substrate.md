# Session and Substrate

Substrate UI is an application built with the independently installed Substrate library.
`topologies/session/` owns its working daily-driver topology and the product behavior built
around it. Other product topologies can live beside `session/`. The public library does not
need the UI repository to run a topology, inspect a record, or use its example topologies.

## Architecture by kind of code

| Kind | Architecture and named owners |
|---|---|
| Public Python computation library | The parts, the Topology that arranges them and holds its Bus, and the durable run record, in the package `substrate`; its tools, model adapters and example topologies in packages beside it |
| Product Python topology | `SessionTopology`, a named class composed of the library's parts, with its mechanisms, in `topologies/session/` |
| Product Python services | Session opening, runs, registry, workspace, prompts, delegation and language features beside that graph in `topologies/session/` |
| Applications | `backend/applications/` reads the applications' manifests, builds each application from the inputs of a run, and runs it; it is not the definition of a topology |
| HTTP transport | `server.py` starts the server; `backend/` holds the listeners, the routes, the trace and the quit |
| Command interface | `command_line/` holds the verbs of `python -m command_line` and their client of the server |
| Electron TypeScript | `src/main/index.ts` starts the app; `src/main/` holds the main process; `src/preload/index.ts` is the bridge to the window; `src/window_host/` and `src/service_host/` are the two utility processes; `src/shared/` holds what several processes read |
| Renderer TypeScript/React | `src/renderer/main.tsx` starts the window and mounts the app; `src/renderer/app/` composes it; `src/renderer/controller/` coordinates panes; `src/renderer/window/`, `src/renderer/views/` and `src/renderer/editor/` draw it |
| Test/observation code | `tests/` checks Python behavior; `harness/` drives UI flows, captures observations and checks signals. Fixtures are inputs, not product ownership boundaries |
| Build/configuration/data | `scripts/`, package manifests and locks define tooling; shipped prompts/manifests retain explicit resource owners |

Standard Electron and React organization does not determine the shape of a topology. The
topology follows Substrate's own concepts, and the transport/window layers operate above it.

## The topology is visible in its files

All paths below are under `topologies/session/`.

| File | Role |
|---|---|
| `topology.py` | `SessionTopology(Topology)`: its constructor builds the parts and hands them to `Topology` |
| `configuration.py` | `SessionConfig`, what that constructor takes |
| `events.py` | The session's events and the fields of each |
| `producers/` | The Producers, put together in `registrations.py` |
| `session_inputs/input_producer.py` | `SESSION_INPUT`, the Producer of every event that comes from outside a run |
| `views/` | The Views, in `projections.py`, and the state of a turn, in `turn_state.py` |
| `predicates.py` | The Predicates several Triggers ask |
| `triggers/` | The Triggers, in `factories.py`, and the input each one hands on, in `inputs.py` |
| `termination.py` | When a run pauses and ends, and the refusal of a policy the session cannot have |
| `build_and_review_runs/report_topology.py` | `ReportTopology`, which a build or a review includes |

This is composition with a library. `producers/registrations.py` imports `Producer` from
`substrate` and makes the session's Producers with it, and `topology.py` subclasses `Topology` as
a small example does. Only the topology is subclassed; every part is an instance. A small example
can put these roles in one file. The session keeps them apart so that a larger program can be read.

The Topology makes its Bus from its other parts. `turn_execution/runtime_setup.py` makes the
`Runtime` of a run, with a record kept on disk and 50,000 microseconds for a Predicate. The thread
of a turn holds that `Runtime` while the run goes on, because an interrupt and the quit reach the
run through it.

## Product layers around the graph

The daily driver also needs registry and record services, opening/resume coordination,
workspace handling, prompt assembly, model/CLI profiles, tools and delegation. Those are
product mechanisms around the graph, with their existing homes inside the session package.
HTTP routes and the Electron/React window expose and control them without becoming pieces of
the public computation library.

`language_analysis/text_measurement/` owns the algorithms, lexicons and reference data. The modules
of `language_analysis/` around it connect them with the session: its child process, settings,
Producer and view. Session events such as language profiles travel through the same runtime
record as other session events. Language analysis is a UI feature, not a public Substrate
dependency.

The example topologies are substrate's. They are installed with it, as `example_topologies`, and the
app holds no version of them. `backend/applications/` holds what a person starts them by: a manifest
for each application, the bundle of guidance some have, the function that builds each from the inputs
of a run, and the runs themselves. An import contract keeps `example_topologies` out of
`topologies/`.

## Installed package boundary

```sh
bash scripts/release/install-local-substrate.sh
npm ci
npm run build
npm run electron
```

The UI has its own `.venv`, locked Python dependencies and Python 3.14.4 pin. Substrate is a
non-editable local package from the sibling checkout during development. Refresh after a
library edit; the script checks both origin and content, including failure when installed
bytes are stale. UI commands use `uv run --project .`, never the sibling environment or a
source-path fallback. This supports developing the library and its consumer together without
publishing a package for every edit.

`npm run pack:runtime` builds the local library wheel into the bundled Python environment
using frozen UI runtime pins. `scripts/release/sync-kernel.sh` performs a guarded complete signed
candidate rebuild for an existing matching clean UI installation: verify candidate provenance,
signature and isolated real smoke before quitting; preserve a backup; restore it if replacement
or reopening fails. It does not copy source files into an installed package or bypass signing.

The UI could be distributed separately from the library without moving its session, language
analysis, editor, or host integration into Substrate. This organization makes that dependency
direction explicit; it does not change either repository's license or publish a release.
