# 10. What substrate holds, by kind

*2026-12-10, kernel worktree `modular-refactor`. This section sorts every package under `substrate/src/substrate/` into four kinds and traces who imports what. Line counts are `wc -l` over each package's `.py` files.*

*How this was done: import edges come from grep (`from|import (substrate.|.+)<pkg>`), so imports made through `importlib` or string names are not counted. I read the module headers named below and `substrate-ui/substrate_boundary.py` lines 1–90. I did not read the bodies of `session/topology.py` (2,030 lines), `session/registry.py` (2,212), `swebench_solver/`, the assay package, or the CLI verbs beyond `daemon.py` and `_daemon.py`.*

## The four kinds

| Kind | What belongs to it |
|---|---|
| 1. Building block | the kernel's nouns, and generic library over them that any topology could use |
| 2. Topology or application | a declaration built from the blocks, for one purpose |
| 3. Session harness | the application that substrate-ui runs: sessions, the registry, delegation, MCP, bundles, prompts, skills |
| 4. Product infrastructure | the CLI, install, the assay and benchmark machinery, conformance |

## Inventory

| Package | Files | Lines | Kind | Evidence |
|---|---|---|---|---|
| `kernel/` | 25 | 5,598 | 1 | the README's nine nouns: Bus, runtime, Producer, Trigger, Route, View, termination, record log. Imports no package of kinds 2–4 (grep: none). |
| `record.py`, `views.py`, `predicates.py`, `joins.py`, `termination.py`, `replay.py`, `composition.py` | 7 | 2,018 | 1 | the read model and its projections, the standard Views and predicates, the fan-in, the termination recipes, replay, composition. None imports kinds 2–4 (grep: none). |
| `testing.py` | 1 | 49 | 1 | test assertions over a record |
| `models/` | 5 | 1,808 | 1, leaning 3 | Responders: Ollama, ensembles, a harness's stream format, rate limits. It imports only the kernel (`models/models.py:41,46`). 26 topology files and 6 session files import it. `harness_streams.py` holds `SUBSTRATE_MCP_SERVER`, which is the session harness's concern. |
| `tools/` | 3 | 1,626 | 3 | file and shell tools, and `background.py`'s process table. Imported by 11 session files and 3 in `tool_loop/`. |
| `language/` | 9 | 2,321 | 4 | text measures (MTLD, lexicons, drift). Imported by 7 session files. It is analysis, not a kernel noun. |
| `topologies/` (24 packages) | 51 | 9,534 | 2 | demos and applications: debate, prisoners' dilemma, game of life, best-of-n, code review, `swebench_solver` (2,401 lines), and others |
| `topologies/tool_loop/` | in the above | 1,798 | **3, filed as 2** | see below |
| `session/` | 37 | 11,449 | 3 | the registry, the session topology, delegation, MCP channel, bundles, prompts, skills, transcript, the session's language view, `runs/` (build, review, hold) |
| `cli/` | 24 | 2,640 | 4 | `substrate run`, `chat`, `daemon`, `replay`, `install` and the rest |
| `assay/` | 21 | 6,225 | 4 | experiment cells, statistics, SWE-bench harness |
| `conformance/` | 3 | 844 | 4 | the kernel's conformance checks |

By kind, about:

| Kind | Lines | Share of `src/substrate/` (about 42,800) |
|---|---|---|
| Building blocks (kernel, top-level modules, `models/`) | 9,500 | 22% |
| Topologies (excluding `tool_loop`) | 7,700 | 18% |
| Session harness (`session/`, `tools/`, `tool_loop`) | 14,900 | 35% |
| Product infrastructure (`cli/`, `assay/`, `conformance/`, `language/`) | 12,000 | 28% |

So the building blocks are under a quarter of the package. The session harness, the application that substrate-ui runs, is the largest single kind.

## Who imports each application-level package

Counts are files that import the package, grouped by where they sit:

| Package | Importers inside substrate | Tests | substrate-ui |
|---|---|---|---|
| `session` | `cli/` 4, `topologies/` 2 | 137 files | `substrate_boundary.py` lines 32–90, and more |
| `topologies` | `session/` 9, `assay/` 8, `cli/` 2 | 78 | the boundary (lines 57–65): `bundled`, three applications, `code_review.DEFAULT_ROLES` |
| `tools` | `session/` 11, `topologies/` 3 | 57 | `tools.background` |
| `models` | `topologies/` 26, `session/` 6, `assay/` 5 | 117 | the boundary (lines 11–20) |
| `language` | `session/` 7, `topologies/` 1 | 12 | the boundary (line 43) |
| `assay` | none outside itself | 28 | the boundary (line 47: `assay.cells`) |
| `cli` | `topologies/coding_flow/gate.py:135`, `assay/swebench.py:42`, `__main__.py` | 18 | the boundary (lines 42, 46): `cli._daemon` and `cli.interpreter` |

Each application-level package is used by the others and by substrate-ui. The kernel uses none of them.

## Five findings

**1. The kernel does not import application code.** No module under `kernel/` imports `session`, `topologies`, `tools`, `models`, `language`, `assay` or `cli` (grep: none). It has two lazy upward imports, both into kind 1:

- `kernel/producer.py:89` imports `substrate.composition` at call time;
- `kernel/view.py:36` imports `substrate.views.KindBuffer` at call time, "so this module's module-load does not reach the api layer".

Both stay inside the building blocks. The kernel does carry one application concept: `kernel/event.py:427–464` defines `ModelUsage`, `ModelRequest` and `ModelResponse`, and `kernel/protocols.py:50` defines `Responder`. A model is one kind of Producer body, so the kernel's vocabulary is not generic at this point.

**2. The session harness is built on a topology filed as a demo.** `topologies/tool_loop/` (1,798 lines) defines the Event kinds every session uses: `ToolCall`, `ToolResult` and `FinalAnswer`. Eleven session modules import them, including:

- `session/topology.py:51,53,1965`
- `session/record.py:32`
- `session/transcript.py:32`
- `session/turn.py:40`
- `session/views.py:19`
- `session/runs/hold.py:35`

So the core of the harness lives in the demo folder. The dependency also runs back the other way:

- `topologies/tool_loop/substrate_tools.py:835` imports `session.registry`;
- `topologies/__init__.py:55` imports `session.ci`.

Session and `tool_loop` depend on each other, through imports made inside functions.

**3. The library starts the app.** `substrate daemon` and `substrate chat` (in `cli/`) talk to substrate-ui's daemon. `cli/_daemon.py:16` says "The daemon is a substrate-ui-side process". `cli/daemon.py:23` reads `[daemon] server_path`, "the absolute path to `substrate-ui/server.py`". `cli/chat.py:347` handles a refusal from substrate-ui's `_session_turn`. The CLI's session verbs therefore need substrate-ui present, while substrate-ui imports the CLI's own daemon client back (`substrate_boundary.py:42`). At this point the boundary runs both ways.

**4. substrate-ui reaches into every kind, private names included.** `substrate_boundary.py` (342 lines) imports from:

- the kernel's internal modules: `kernel.runtime`, `kernel.log.record`, `kernel.trigger`, `kernel.producer`, `kernel.view`;
- `termination`, `testing` (test assertions, in product code, line 56), `models`;
- `session` (registry, runs, workspace, language view, config, environment, model class);
- `topologies` and three named applications;
- `language`, `assay.cells`;
- `cli._daemon`, a module with a leading underscore (line 42), and `cli.interpreter`.

There is no public API. The kernel's README points to `docs/api.md`. `topologies/README.md` still says the topologies are built "only on the public `substrate.api` surface", and `api.py` no longer exists (as the code self-expression review found).

**5. Most of the topologies are demos, and nothing in the product uses them.** Most of the 24 topology packages are not imported by `session/`, `cli/` or substrate-ui: debate, prisoners' dilemma, game of life, the conversation ablation, the r1–r3 ensembles. They are reached through the registry in `topologies/__init__.py`, by name, from `substrate topology list` and `demo replay`. Their imports into the core are `models/` (26 files) and the kernel. The exceptions are:

| Topology | Who reaches it |
|---|---|
| `tool_loop` | the harness's core (finding 2) |
| `code_review` | the boundary, for its roles |
| `applications/` (best-of-n verified, fanout review, research sweep, pair coding manifests) | substrate-ui's application launcher |
| `swebench_solver` (2,401 lines) | `assay/` |
| `coding_flow` | imports `cli.interpreter` (`coding_flow/gate.py:135`) |

## What this says about the boundary

Substrate holds four products in one package:

- a kernel and its library (about 22%);
- a set of demo topologies;
- the session harness that substrate-ui runs;
- a research and benchmark rig (`assay/`, `language/`, `conformance/`).

The kernel layer is clean: nothing in it imports up. The other three layers import each other, and substrate-ui imports from all of them, private modules included. The session harness, which is the substance of what substrate-ui is, lives in the kernel's repository. Its core Event kinds sit in a demo topology, and the library's CLI starts the app's daemon by path.

## Facts the synthesis needs

1. Building blocks are about 9,500 of about 42,800 lines. The session harness is about 14,900, the largest kind.
2. The kernel imports no application code. Its one application concept is the model request, response and responder types in `kernel/event.py` and `kernel/protocols.py`.
3. The session harness's core Event kinds (`ToolCall`, `ToolResult`, `FinalAnswer`) are defined in `topologies/tool_loop/`. `session` and `tool_loop` import each other, through imports made inside functions.
4. `substrate`'s CLI depends on substrate-ui at run time (`cli/daemon.py:23`, `server_path`), and substrate-ui imports the CLI's private daemon client (`substrate_boundary.py:42`).
5. substrate-ui's one boundary module imports from every kind: kernel internals, `testing`, the session harness, named topologies, `assay`, `language` and `cli._daemon`. No public API stands between the two repositories.
