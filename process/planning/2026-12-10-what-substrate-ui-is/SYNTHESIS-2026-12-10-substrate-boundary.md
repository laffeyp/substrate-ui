# 13. The boundary between substrate and substrate-ui

*Synthesis of sections 10–12, 2026-12-10, worktree `modular-refactor`, corrected by the review in `REVIEW-2026-12-10-substrate-boundary.md`. Each claim cites its section, and the sections cite the code. The package is 44,144 lines. Line counts differ by section: section 10 counts the building blocks with `models/` (about 9,500, 22%), section 11 without it (7,697, 17%).*

## What the research found

Substrate is four things in one package. Only one of them is the kernel.

| Kind | What it holds | Lines | Section |
|---|---|---|---|
| Building blocks | `kernel/`, the read model and projections (`record.py`), the standard Views, predicates, joins, termination recipes, replay, composition, `testing.py`, `conformance/` | 7,697 (17%); with `models/`, about 9,500 (22%) | 10, 11 |
| The agent harness | `session/` (registry, the session topology, delegation, MCP channel, bundles, prompts, skills, the workspace's git rules, a session's runs), `tools/`, and `topologies/tool_loop/` | about 14,900 (35%) | 10 |
| Examples and research | the topologies (`BUNDLED` registers 18 names, among them `session`, `daily` and three applications; the r1–r3 spec references and `walkthrough` are not bundled); `assay/`, `language/` | about 7,700 of topologies; about 9,400 of research rig | 10, 12 |
| Program infrastructure | `cli/`: `run`, `replay`, `install`, and the `chat` and `daemon` verbs | 2,640 | 10 |

The kernel layer is clean: nothing under `kernel/` imports a package of the other three kinds (section 10, finding 1). Every other line is crossed somewhere:

1. **The harness is built on a demo.** `ToolCall`, `ToolResult` and `FinalAnswer`, the Event kinds every session record carries, are defined in `topologies/tool_loop/`. Nine session files import `tool_loop`, and `session/topology.py:51` takes the demo's private `_tool_factory`. `tool_loop` imports `session.registry` back (sections 10, 12).
2. **The library starts the app.** `substrate chat` and `substrate daemon` launch `substrate-ui/server.py` by a configured path (`cli/daemon.py:23`). substrate's `run_topology` tool calls the substrate-ui daemon over HTTP, so a model running a topology goes from substrate to substrate-ui and back into substrate (section 11).
3. **The kernel's vocabulary names the UI.**
   - `FileWritten` is "a file a view wrote… The daemon writes it" (`session/structs.py:157`).
   - `Attachment` cites "substrate-ui design D94" (`session/vocabulary.py:141`).
   - substrate's source names substrate-ui on 20 lines in 14 files (review).
4. **The UI reaches past any public surface.** The seam is one file, `substrate_boundary.py` (342 lines, 99 importers, no version pin), and it imports from every kind:
   - kernel internals;
   - `testing.py`, in product code;
   - the harness;
   - named demo topologies (`code_review.DEFAULT_ROLES`, `tool_loop.INJECTED_EVENT_KINDS`);
   - `assay.cells`;
   - the CLI's private `cli._daemon`.

   It re-exports private registry names. It also rebuilds the `api` module substrate retired (sections 10, 11).
5. **A session is defined in two repositories.** The registry and the session topology are substrate's. Each session's tool set is assembled in `substrate-ui/daemon/sessions/build.py`. The application catalog ships as manifests inside substrate's demo folder (`topologies/applications/`). The daemon holds the table that chooses each application's builder: four builders, all substrate's, `pair_coding_application` among them (`daemon/runs/applications.py:106–118`). The demo named `pair_coding` is registered as `pair_coding_chunked` (sections 11, 12; review).
6. **Code already moves across the line in both directions.** `session/workspace.py` says its functions "moved here from `substrate-ui/server.py`" (section 12).

## What substrate-ui is, from the boundary

The first synthesis (`SYNTHESIS-2026-12-10-what-substrate-ui-is.md`) found that substrate-ui shows a tree of runs, takes a person's input into them, and keeps a workspace beside them. Sections 10–12 show where that thing lives:

- **The runs and their inputs are the harness**, substrate's `session/`: the registry, the session topology, delegation and external events through `append_event`.
- **The workspace's git rules are in substrate**, `session/workspace.py`. Its file operations are in substrate-ui twice, in Python and in TypeScript (section 5).
- **The Views and the surface are substrate-ui's.**

So the harness is not substrate's and not substrate-ui's. It is the larger part of the one thing the user described: "a highly specific and detailed harness and orchestration environment for large language models", with "the user interface on top of that". Today it is split across both repositories and imported through a seam that has no public surface.

## The shape the evidence supports

The evidence supports three layers, each importing only the one below it.

1. **substrate: the building blocks.**
   - The nine nouns, the record and its projections, Views, predicates, joins, termination, replay, composition and conformance.
   - No model types in the kernel. The kernel's Producer is opaque ("it sees the input, the output, and nothing between"), and a model is one kind of Producer body. `ModelRequest`, `ModelResponse`, `ModelUsage` (`kernel/event.py:427–464`) and `Responder` (`kernel/protocols.py:50`) are an application concept in the kernel, and they leave it.
   - An agent library above the kernel, in substrate: the model adapters (`models/`) and the file and shell tools (`tools/`). Both are the means any LLM topology uses, so the examples and the harness both build on it.
   - Each `session/` module is placed by what it is, not by what it imports today. `workspace.py` holds a session's git worktrees, so it is harness. `context_windows.py`, `naming.py`, `environment.py`, `model_class.py` and `templates/interpolate.py` each get the same test.
   - A CLI that runs and replays a topology.
   - No sessions, no named applications, no knowledge of a daemon or a view.
   - The examples (the demos, the spec references) leave the installed package. They stay in the repository as an examples folder the package never imports. Sixty-eight test files import topologies without importing `session`. Kernel tests that depend on demo topologies are a coupling to remove: each such test builds the topology it needs.
   - Its public API is written. `docs/api.md`, which the README links (line 115), does not exist, and `substrate.api` is retired. The seam needs the API before it can narrow to it.

   This matches the user's statement: "substrate should just not have any topologies in it. It should just be the building blocks."
2. **The harness: the program's domain.**
   - The session topology and its Event kinds, which leave `tool_loop`.
   - The registry, delegation, the MCP channel, skills, bundles, prompts and applications.
   - The workspace in one place and one language.
   - The missing nouns from `SYNTHESIS-2026-12-10-what-substrate-ui-is.md`, named here: external event, parent link, workspace, binding and follower.
3. **The surface: the program's interface.**
   - The daemon as HTTP over the harness, which no longer assembles sessions itself.

One call still runs upward: `run_topology`, a harness tool, reaches the daemon over HTTP. Under these layers the tool calls the harness's run API in process, and the daemon only serves it.
   - The hosts, and the window's Views and panes.

Under this shape each of the six crossings above has one fix:

| Crossing | Under the three layers |
|---|---|
| 1, the demo under the harness | The demo moves out, and its Event kinds move into the harness. |
| 2, the CLI and tool calling the UI | The `chat` and `daemon` verbs and `run_topology` belong to the harness's program, not to substrate. |
| 3, the UI's words in the kernel | `FileWritten` and `Attachment` are harness vocabulary, not kernel vocabulary. |
| 4, the seam | It becomes the kernel's public API, which has yet to be written. |
| 5, the split session | The session is defined in one layer. |
| 6, code moving both ways | It stops, because the direction is fixed. |

## Four questions, settled

The user's own statements and named practice settle each of these.

1. **The harness lives in substrate-ui.**
   - The user said "substrate UI is now its own program" and substrate "should just be the building blocks".
   - Martin's common-closure principle (code that changes for the same reasons belongs in one package) and common-reuse principle (code reused together belongs together) point the same way.
   - The harness serves one program, substrate-ui.
   - substrate's `chat` and `daemon` verbs already launch `substrate-ui/server.py`, so they move with the harness.
   - A package between the two repositories would have one importer.
2. **substrate's product is the library and its examples.** `pyproject.toml` says version 2.0.0, and 1.1.2 is the last tag. The wheel ships all of `src/substrate` today, session, topologies, assay and records included, under one console script, `substrate`. The README already describes it that way: the nouns, a CLI that runs and replays a topology, and "what else you can build" as examples.
3. **The research rig leaves the kernel package, and the harness takes the part it uses.**
   - `assay/` and `swebench_solver` are applications of the building blocks, like the demos, and leave the kernel package.
   - `language/` splits by what each part is. The language view is a View over a session's record, so it goes with the harness. The text measures (MTLD, lexicons, drift) are research tools, so they go with the research code.
4. **The workspace's file operations live in the TypeScript service host.**
   - The connection refactor's rule is that no request may stall a window (BLACKBOARD, 2026-12-05). The service host exists to keep that rule, and it carries the requests today.
   - The Python copy answers only the cases the TypeScript copy hands back, mostly the eight ways Python and JavaScript regular expressions differ.
   - The editor is the one user of these operations. Search is therefore defined by JavaScript's rules, and the daemon's copy goes.
   - The reason is what the operations are, not where the traffic runs today. The editor is a View, and serving a View's reads and the person's saves belongs to the surface. The service host is the surface's process for that work.
   - The model's file tools run inside the session in Python. That is a different job: they are a Producer's actions, not a View's reads.

## Reasoning this synthesis does not use

Where code sits today, and what it imports today, is never a reason for where it belongs. That placement is the thing under review. The review in `REVIEW-2026-12-10-substrate-boundary.md` used it in five places: the model types are "already kernel types", `tools/` "imports only the kernel", session modules "import no other session module", 68 tests "import topologies", and the import-linter contract "puts session above topologies". Each review point was checked against what the thing is before it was applied here.

## Imports no check sees

Three loads go by string or path, so grep and import-linter miss them:

- `session/application_registry.py:208` loads `substrate.topologies.applications`.
- `cli/_common.py:67` loads by path.
- `cli/chat.py:318` loads by path.

A layer contract over the new shape must cover them (review).
