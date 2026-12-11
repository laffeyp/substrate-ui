# 12. Topologies and the session harness

*Part C of the boundary research, 2026-12-10, worktree `modular-refactor`. Paths are under `../substrate/src/substrate/` unless they start `substrate-ui/`. Read: `topologies/README.md` lines 1–60, `topologies/__init__.py` lines 150–235, the module docstrings of every topology package, `session/workspace.py` lines 1–25 and its signatures, `session/application_registry.py` lines 1–30, `session/registry.py` lines 164–170, and the producer lines of `session/topology.py` (by grep). Counted by grep: test files that name each topology, and committed records. Not read: the bodies of `session/topology.py` (2,030 lines) and `session/registry.py` (2,212), `swebench_solver/` (2,401), `tool_loop/` beyond its imports, `conformance/`, `cli/`.*

## The topologies

`topologies/` holds 29 folders. `BUNDLED` (`topologies/__init__.py:171–219`) registers 19 names for `substrate run --topology`. The README calls them "runnable demonstration topologies, built only on the public `substrate.api` surface" (`topologies/README.md:3–4`).

| Name | Lines | Committed record | Test files naming it | What it is |
|---|---|---|---|---|
| `code_review` | 234 | yes | 28 | demo: N reviewers, quorum, judge |
| `pair_coding` (bundled as `pair_coding_chunked`) | 223 | yes | 10 | demo: driver and navigator |
| `recursive_decomposition` | 207 | yes | 6 | demo: recursive Trigger |
| `debate`, `prisoners_dilemma`, `intel_asymmetry` | 49, 79, 105 | yes | 5, 3, 3 | demos of the conversation engine (`_shared/`, 313) |
| `natural_conversation` (+ `_bare`, record only) | 112 | yes | 8 | demo: the emergence ablation |
| `adversarial_pair` | 196 | yes | 3 | demo: writer and red team |
| `game_of_life` (+ `_glider`, record only) | 236 | yes | 5 | demo: tick simulation; the glider is a UI rendering fixture (`__init__.py:194–196`) |
| `tool_loop` | 1,798 | yes | 19 | demo by its README row; in fact the product's tool loop (below) |
| `swebench_repair` (record only), `swebench_solver` | 2,401 | repair yes | 3, 18 | research: SWE-bench |
| `coding_flow` | 623 | no | 13 | research app: best-of-N with a real build gate, not byte-reproducible |
| `code_evolution` | 381 | no | 3 | research: FunSearch-style loop |
| `best_of_n` | 336 | no | 5 | shared sub-topology |
| `r1_ensemble`, `r1_ensemble_declared`, `r2_pipeline`, `r3_codesynth` | 153, 106, 328, 233 | no | 2 each | the product spec's reference topologies (§8); `r3_codesynth` is the one user of `composition.py` |
| `walkthrough` | 219 | no | 0 | runner for the reference topologies |
| `applications/` (`fanout_review`, `best_of_n_verified`, `research_sweep`, plus manifests and `.bundle` folders for `code_review`, `pair_coding`, `daily`) | 648 | four records (`fanout_review`, `best_of_n_verified`, `research_sweep`, `daily`) | 3, 9, 7, 6 | the UI's application catalog |
| `session` (CI variant), `daily` | in `session/` | `session/records/ci_mode.record` | — | the product: `ci_session_topology` with a scripted three-turn opener (`__init__.py:204–210`) |

No topology is named under `conformance/` (grep).

Each topology belongs to one of four groups:

- **Demos** (11 names): code review, chunked pair coding, recursive decomposition, the three asymmetries, the ablation pair, the adversarial pair, game of life and its glider. Each exists to show one kernel mechanism, and each ships a record.
- **Research** (5): the two SWE-bench folders, `coding_flow`, `code_evolution` and `best_of_n`.
- **Spec references** (5): `r1`–`r3` and `walkthrough`.
- **The product**: the session topology, run sessions, delegate and the pair-coding composite, all in `session/`. The application catalog, which `substrate-ui` serves, sits in `topologies/applications/`.

## Who runs them

| Runner | What it runs |
|---|---|
| The CLI | `BUNDLED`, through `register_all` (`topologies/__init__.py:225–230`). |
| Tests | Every topology except `walkthrough`. |
| substrate-ui | Reaches into `topologies/` in six places (`substrate-ui/substrate_boundary.py:57–122`): `bundled` (record names and paths, for the rail and `/api/records`), the three application topologies, `code_review.DEFAULT_ROLES`, and `tool_loop`'s `INJECTED_EVENT_KINDS` and `substrate_tools`. It also imports `pair_coding_composite` and `application_registry` from `session/`. `application_registry.load_manifests` scans `substrate.topologies.applications` (`session/application_registry.py:196–208`). |

The UI's "applications" are therefore manifests that the kernel package ships inside its demo folder. The daemon builds a fourth one, `pair_coding`, itself (`substrate-ui/daemon/runs/applications.py:106–125`). In the bundled registry the name `pair_coding` is taken by that session composite, so the demo of the same name registers as `pair_coding_chunked` (`topologies/__init__.py:173–178`).

## The product depends on a demo

The session package imports its core Event kinds and its tool factory from the `tool_loop` demo:

- `ToolCall`, `ToolResult` and `FinalAnswer` come from `topologies.tool_loop`. Seven session modules import them: `context_slice.py:19`, `handoff.py:12`, `record.py:32`, `transcript.py:32`, `views.py:19`, `turn.py:40` and `topology.py:51–53`.
- `session/topology.py:51` takes `_tool_factory`, a private name, from `tool_loop`.
- substrate-ui imports `tool_loop.substrate_tools` (`substrate_boundary.py:122`). These are the tools the model calls in a session.

The README lists `tool_loop` as one demo among twelve. In the code it is the base of the product: the kinds every session record carries, and the tools every session runs. A demo package that the product needs cannot be removed or changed as a demo. So substrate's line between building blocks and examples is crossed in its own tree, before substrate-ui is involved.

## The session topology and the kernel's nouns

`session/topology.py` declares these Producers by name (grep, lines 1409–1565): `session_started`, `model`, `tool`, `return`, `session_end`, `session_prompt`, `first_message`, `interrupt_fragment`, `skill_fragment` and `language`. Its Events are Structs in `session/structs.py:23–285`: `UserMessage`, `ModelReply`, `Park`, `Returned`, `SessionEndRequested`, `InterruptRequested`, `FileWritten`, `SessionChanged`, `HarnessToolCall`, `HarnessToolResult`, `TopologyRunStarted`, `TopologyRunEnded` and others. It uses the kernel's nouns as the kernel defines them. It bends them in four places:

1. **The person's first message is a Producer's output.** `first_message_producer` (`session/topology.py:1541`) writes the opening `UserMessage` on an empty record. Every later message arrives as an external event with `producer: null` (section 3; the review's correction 1). So the same Event kind, from the same person, carries two encodings of who wrote it.
2. **Resuming past `RunFinalised`.** The registry resumes an ended session (`session/registry.py:1131–1136`, cited by the review), while the kernel says `RunFinalised` "is terminal and no event follows it" (`kernel/runtime.py:803–805`). A session record therefore holds several runs. The session package extends the kernel's Run with no noun for the extension.
3. **External events.** The kernel's three entry points exist (section 3). The session package adds `append_event` and puts `FileWritten` and `InterruptRequested` through them. `FileWritten` is "a file a view wrote", recorded only (`session/structs.py:157–164`).
4. **Nesting.** A delegate child is a sibling record joined by `composite_of` (`session/registry.py:164–170`; the comment cites kernel K333, "delegate children nest"). It is not the kernel's `composition.py`, which only `r3_codesynth` uses. The kernel ships two kinds of nesting, and the product uses the one the README does not describe.

## The missing nouns, inside substrate

| Noun found missing in `SYNTHESIS-2026-12-10-what-substrate-ui-is.md` | In substrate's session package |
|---|---|
| external event | half-exists: the kernel docstrings use the phrase "external event" (`kernel/runtime.py:819`); no type carries it, and `append_event` is the registry's verb for it |
| parent link | half-exists: `SessionManifest.composite_of` with `descendants()` for the end cascade (`registry.py:164–170`). Runs a session starts are tracked elsewhere (`session/runs/`; the daemon's `app.runs`, section 4). |
| workspace | exists as a module: `session/workspace.py`, "A session's workspace as a git repository" (lines 3–15): `ensure_repository`, `make_worktree`, `worktree_diff`, `make_detached_worktree`. Its docstring says these "moved here from `substrate-ui/server.py`". It owns the repository and its worktrees, not the files a session reads and writes; those live in the daemon and the service host (section 5). |
| binding | absent; a pane is a UI noun |
| follower | exists in the kernel as `kernel/log/live.py` `attach` / `LiveRecord` (section 1); the session package adds no session-level follower |

## What the boundary looks like from here

These facts set where the line between substrate and substrate-ui runs today:

- `session/` is 10,456 lines across 33 modules. It holds the session store (`registry.py`, 2,212 lines), the application catalog's loader, prompts, bundles, skills, MCP channel, delegation and the workspace's git rules. These are the daemon's domain. Sometimes code moved from `substrate-ui` into it ("moved here from `substrate-ui/server.py`", `session/workspace.py:12–14`).
- `topologies/` mixes four groups (demos, research, spec references, the UI's applications), and the product imports its Event kinds from one demo.
- substrate-ui imports from both folders through `substrate_boundary.py`, including private-looking demo internals (`DEFAULT_ROLES`, `INJECTED_EVENT_KINDS`).

## Facts the synthesis needs

1. Substrate ships 19 bundled topology names: 11 demos, 5 research, 5 spec references. The product's session topology, its applications, delegate and pair coding live in `session/` and `topologies/applications/`.
2. The session package imports `ToolCall`, `ToolResult`, `FinalAnswer` and `_tool_factory` from the `tool_loop` demo, in seven modules. The product rests on a demo.
3. substrate-ui's application catalog is shipped inside substrate's `topologies/applications/` and loaded by `session/application_registry.py`. One application, `pair_coding`, is built in the daemon instead.
4. The session topology bends the kernel in four places: a Producer writes the first message, ended sessions resume past `RunFinalised`, external events go through a registry verb with no type, and nesting uses sibling records rather than `composition.py`.
5. Of the five missing nouns, workspace exists as a module (`session/workspace.py`, git only), parent link and external event half-exist, follower exists in the kernel, and binding is the UI's alone.
