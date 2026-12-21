# Session and Substrate

Substrate UI is an application built with the independently installed Substrate library.
`topologies/session/` owns its working daily-driver topology and the product behavior built
around it. Other product topologies can live beside `session/`. The public library does not
need the UI repository to run a topology, inspect a record, or use its preserved examples.

## Architecture by kind of code

| Kind | Architecture and named owners |
|---|---|
| Public Python computation library | Declarative topology shapes, single-writer Bus, asynchronous Runtime and durable records in the separate `substrate` package |
| Product Python topology | Cohesive graph declaration and mechanisms in `topologies/session/`; public library objects compose the graph |
| Product Python services | Session opening, runs, registry, workspace, prompts, delegation and language features beside that graph in `topologies/session/` |
| Applications | `backend/applications/` reads the applications' manifests, builds each application from the inputs of a run, and runs it; it is not the definition of a topology |
| HTTP transport | `server.py` composes the server; `backend/` owns listeners, routes and request/response handling |
| Command interface | `command_line/` owns CLI parsing and daemon interaction |
| Electron TypeScript | `src/main/index.ts` enters the main-process composition; `src/main/` owns application lifecycle and host services; preload code defines the renderer bridge |
| Renderer TypeScript/React | `src/renderer/window/` bootstraps windows; `src/renderer/app/` composes the application; `src/renderer/controller/` coordinates panes; `src/renderer/views/` and `src/renderer/editor/` render and edit |
| Test/observation code | `tests/` checks Python behavior; `harness/` drives UI flows, captures observations and checks signals. Fixtures are inputs, not product ownership boundaries |
| Build/configuration/data | `scripts/`, package manifests and locks define tooling; shipped prompts/manifests retain explicit resource owners |

Standard Electron and React organization does not determine the shape of a topology. The
topology follows Substrate's own concepts, and the transport/window layers operate above it.

## The topology is visible in its files

All paths below are under `topologies/session/`.

| File | Role |
|---|---|
| `definition.py` | Assemble and return the complete public `Topology` declaration |
| `events.py` | Session-owned typed payload definitions |
| `bus.py` | External-event declarations, predicate budget and the public Runtime factory |
| `producers.py` | Instantiate the session's public `Producer` objects around its computations |
| `views.py` | The session's declared projections |
| `predicates.py` | Conditions used by the graph |
| `triggers.py` | Event-to-producer connections and policies |
| `trigger_inputs.py` | Input construction for those connections |
| `termination.py` | Pause/end policy and the existing prohibition on incompatible completion policy |
| `config.py` | Configuration supplied to the session declaration |

This is composition with a library. For example, `producers.py` imports `Producer` from
`substrate` and constructs real producer declarations. It does not implement another producer
engine. `definition.py` returns the same `Topology` type a small public example returns.
Small examples can put these roles in one or two files; the mature session separates them to
make its larger program legible.

`bus.py` does not subclass the Bus or invent a `BusSpec`. Its `create_runtime(record_root)`
returns `Runtime(record_root, persistent=True, budget_us=50_000)`. The runtime creates the live
Bus for a run. The session worker creates its Runtime on its running event loop and uses the
same run/resume execution machinery as a public topology.

## Product layers around the graph

The daily driver also needs registry and record services, opening/resume coordination,
workspace handling, prompt assembly, model/CLI profiles, tools and delegation. Those are
product mechanisms around the graph, with their existing homes inside the session package.
HTTP routes and the Electron/React window expose and control them without becoming pieces of
the public computation library.

`language/analysis/` owns the algorithms, lexicons and reference data. The surrounding
`language/` modules integrate analysis with the session and its child process, settings,
producer and view. Session events such as language profiles travel through the same runtime
record as other session events. Language analysis is a UI feature, not a public Substrate
dependency.

The library owns the preserved example factories, manifests, bundles and templates. `backend/applications/`
and product resource lookup can discover them through the installed package while retaining
the product's session manifests and shipped guidance. There is no second copy of those public
toy topologies inside the session package. Richer examples are future work, separate from this
core organization.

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
