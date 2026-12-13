# PLAN — the master refactor of substrate and substrate-ui

*2026-12-10. Supersedes `../2026-12-07-modular-refactor/PLAN-2026-12-07-modular-refactor-r5.md`. Written from `../2026-12-10-what-substrate-ui-is/`: the glossary, the two syntheses and their reviews. The layer plans beside this file give each layer's target and the mapping of every current source file into it. This file gives the target's frame, the contracts between the layers, the order of work and how each card is checked.*

## 1. The goal

The code states what the thing is.

- substrate is a set of building blocks: the kernel's nouns and the library over them.
- substrate-ui is one program, an orchestration environment for language models with a surface on top. It is a tree of Runs, Inputs into them, a Workspace beside them, and Views of all three.

Every module carries one of these nouns, hides one decision, and writes only its own state. Every file is under 500 lines at 100 columns. Every name is a full word. Line counts follow from this; they are not the goal.

## 2. The principles

1. **Target first.** Each card is graded against this plan's target and the target's checks, not against "the code moved".
2. **Placement by what a thing is.** Where code sits today, and what it imports today, is never a reason for where it belongs.
3. **A module hides one decision and writes its own state** (Parnas 1972). Every target table names both. A module with neither merges into its caller.
4. **Fields move before functions.** Moves are checked as moves. A rewrite is allowed where a move cannot give data one owner. Each rewrite is its own card, and it names the specs and gates that drive the code it rewrites.
5. **One interface per job, not one per caller.** An interface that lists most of what its caller needs marks a boundary in the wrong place.
6. **Names are set before renames.** Names are full words and come from the glossary's nouns. The names this plan adds are in section 4.
7. **A file holds no comment but one at its top**, which says what the file is. Constraints are tests or checks; history lives in git and the planning record.
8. **Reviews are verified, analysed, then applied.** A review point that argues from today's placement is rejected.
9. **Defects found by the research get their own cards.** A card that fixes behaviour is never a move.

## 3. The layers

Each layer imports only the layers below it.

| Layer | Repository and place | What it is |
|---|---|---|
| 5. Surface | substrate-ui `electron/`, `web/` | Electron's processes; the controller's Views; the window, its panes and the editor |
| 4. Daemon | substrate-ui `daemon/`, `server.py` | HTTP over the orchestration layer, and the program's process (listeners, quit, trace) |
| 3. Orchestration | substrate-ui `orchestration/` (a new Python package) | sessions as Runs, Inputs, parent links, applications, delegation, the MCP channel, skills, bundles, prompts, the workspace's git rules, the language view |
| 2. Agent library | substrate `substrate/agents/` | model adapters, the model request and response types, file and shell tools, the tool loop and its Event kinds |
| 1. Building blocks | substrate `substrate/` (the kernel and the library over it) | the nine nouns, the record and its projections, Views, predicates, joins, termination, replay, composition, conformance, test assertions, a CLI that runs and replays a topology |
| Beside | substrate `examples/`, `research/` | the example topologies; the assay, SWE-bench and text-measure research. Neither is imported by the package. |

The orchestration package is not named `harness/`, because `substrate-ui/harness/` holds the test harness.

## 4. The nouns this plan names

| Noun | Meaning | Home |
|---|---|---|
| `ExternalEvent` | an Event put on a record from outside the topology, with no producer | building blocks (the kernel's three entry points produce it) |
| `run` | the kernel's run: `RunStarted` to `RunFinalised`, one `Runtime` | building blocks; unchanged |
| `RunRecord` | a record root holding a sequence of runs, with its starter, whether a person may write to it, and its parent link. The README already calls the Bus on disk the "run record". A session, a delegate child, a session's held run and a one-shot application each are one RunRecord. | orchestration |
| `ParentLink` | the edge from a RunRecord to the RunRecord that started it | orchestration |
| `Input` | an external event on a RunRecord, a cancel of a Producer, or a manifest edit | orchestration, and its echo in the surface |
| `Workspace` | the folder a RunRecord's producers and the person write | orchestration (git rules); surface (the files a View reads and the saves a person makes) |
| `Follower` | reading a growing record from a cursor | daemon (one route), surface (one attach) |
| `Binding` | a pane pointed at one RunRecord; its kind says whether the person may write | surface |
| `View` | any projection of a record | every layer; the word replaces fold, index, derive, lens and snapshot where they name a projection |

## 5. The layer plans

| Layer | Plan | Scope of current files |
|---|---|---|
| Building blocks, examples, research | `layers/PLAN-2026-12-10-master-refactor-building-blocks.md` | `coverage/scope-building-blocks.txt` |
| Agent library | `layers/PLAN-2026-12-10-master-refactor-agent-library.md` | `coverage/scope-agent-library.txt` |
| Orchestration | `layers/PLAN-2026-12-10-master-refactor-orchestration.md` | `coverage/scope-orchestration.txt` |
| Daemon | `layers/PLAN-2026-12-10-master-refactor-daemon.md` | `coverage/scope-daemon.txt` |
| Hosts and workspace | `layers/PLAN-2026-12-10-master-refactor-hosts-workspace.md` | `coverage/scope-hosts-workspace.txt` |
| Controller | `layers/PLAN-2026-12-10-master-refactor-controller.md` | `coverage/scope-controller.txt` |
| Window and editor | `layers/PLAN-2026-12-10-master-refactor-window-editor.md` | `coverage/scope-window-editor.txt` |
| Electron main | `layers/PLAN-2026-12-10-master-refactor-electron-main.md` | `coverage/scope-electron-main.txt` |
| Test harness and tooling | `layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md`, `-part-2a.md` to `-part-2f.md` | `coverage/reading/part-test-harness-1.txt`, `-2a.txt` to `-2f.txt` |
| substrate's tests | `layers/PLAN-2026-12-10-master-refactor-substrate-tests-part-1.md`, `-part-2.md` | `coverage/reading/part-substrate-tests-1.txt`, `-2.txt` |

Every layer plan rests on a full read of every file in its scope; each opens with its "Read in full: N of N files" line.

`coverage/inventory.txt` lists every tracked source file in both repositories (`git ls-files`, less `process/`, `docs/` and `runs/`): 1,393 files, 137 of them under `_deprecated/`. It is the list the layer plans were written from, and `check_coverage.py` proves each file in it has a home. `coverage/inventory-current.txt` is the same listing taken from the tree at the start of a stage (2026-12-13, before stage 6: 1,787 code files in both repositories); `breakdown/build_breakdown.py` checks the paths a card writes against it and the layer plans, and it is written again at the start of each stage. A scope is only who reads a file. Where the file goes is decided by what it is, and may be another layer. The 93 files under `_deprecated/` (`coverage/scope-deprecated.txt`) are retired code. They leave the tree, and git keeps them.

## 6. Rulings between the layers

The layer plans asked questions of each other, and their full reads contradicted the first version of these rulings in about twenty places, each with line evidence. Each ruling below is settled by what the thing is. Where a layer plan says otherwise, this section governs, and that plan's first card amends its own text.

1. **Topology patterns live in the agent library.** A pattern is a topology that a topology in another folder builds on: an application, an example or the research. By that test the patterns are `best_of_n` (with a `Verdict` of its own, not `coding_flow`'s), `code_review` whole (`fanout_review.py:25, 122-131` composes it), and `coding_flow` with its gate and task (`assay/coding.py:35-41`, `code_evolution/__init__.py:70-71`). They go to `substrate/agents/patterns/`.
2. **The program's applications live in orchestration.** All five manifests and their topologies go to `orchestration/applications/`: `code_review` (whose builder makes `fanout_review`, wire name kept), `best_of_n_verified`, `research_sweep`, the `pair_coding` composite, and `daily`, which opens a standing session. The string load of `substrate.topologies.applications` becomes an import. The demo topologies stay examples. substrate-ui imports `substrate`, `substrate.agents` and `substrate.language` only, never example or research code. The `list_topologies` tool lists the program's applications. `demo_topologies.py` is a substrate-ui test fixture, not an example. Examples and research are folders in the substrate repository, imported only by their own tests.
3. **Text measures are a library in substrate; their program-specific parts are orchestration's.** MTLD, the lexicons, the profile, relation, drift's mechanism and the catalog's measures go to `substrate/language/`, below the program and the research. What names the program's settings goes to `orchestration/language/` with the language view: `catalog.Group` (`catalog.py:20-26`), the fourteen explanations that name length, tone and guidance, `RELATION_LANES` (817-825), `drift.WATCHED` (45-62). Token counting is a model concern, `CLAUDE_FACTOR` included, so `token_count` goes to the agent library. That removes `inspect_record`'s upward import (`substrate_tools.py:359`). The orchestration and substrate-tests plans import `count_tokens` from the agent library, not from `substrate.language`.
4. **The choice of a session's model is orchestration's.** The CLI adapter table, the version pins and probes, the resolver, the context-window chain and documented table (`context_windows.py`, `transcript.py:51-180`) and the model class (`model_class.py:29-103`) go to `orchestration/drivers/`. The responders and stream parsers are agent library. The MCP server name leaves the stream module for orchestration. The sign-in terminal is a process the daemon runs, so it stays in the daemon.
5. **Assays: the research writes the report, and the program reads it.** `substrate/assay_format.py` holds the cell row, meta, sidecar, verdict and reason vocabulary, and the report file's shape. Building a report needs the problem bank and a 5,000-sample bootstrap (`cells.py:19-20, 129-141`, `report.py:331`), which is research work. So the research writes `report.json` beside its cells, and the daemon's `/api/assays` reads it through `assay_format`. The daemon no longer calls `report_from_cells`.
6. **A record is a sequence of runs.** A RunRecord whose last run is finalised and which receives an `ExternalEvent` starts a new run on the same record. `RunStarted` gains `previous_run_id` (a vocabulary bump, scheduled in stage 3 with B9). This replaces the registry's current path for a turn on an ended session (`registry.py:1118-1123`, which resumes past `RunFinalised` under the Architect's ruling of 2026-09-25). The behaviour that ruling wants, an ended session accepting turns, is kept; only the mechanism changes. The session topology already ends on `finalise_on(SessionEnded)`, not on a count, because counts restored from the whole record would finalise a resumed session at its next event (`topology.py:1939-1941`). B9 keeps that rule, starts each new run's counts at zero, and adds a gate for it. A save into an ended session uses the same rule and reaches the record. A session with no record yet has nothing to append to, so its save stays `off_record`, by name.
7. **Workspace requests key by Workspace.** The service host already keys every operation by the resolved folder (`files.ts:706-707`: every message carries `session` and `root`; `files.ts:733`: watchers keyed by folder). It carries a session only because every file signal's payload requires `session_id`. Those twelve signals gain a `workspace` field in one vocabulary change, and keep `run_record` for the trace. The editor's Documents key by Workspace and path.
8. **substrate's command line runs what it is given.** substrate keeps `run`, `replay`, `tail` and `install`, and the verbs over the building blocks. A topology is named by module path (`--topology-module`). The bundled name registry, `--topology NAME`, `topology list` and `demo` go: examples are run by their module path, and no `record` verb exists to keep (`cli/__init__.py:43-64`). `score` reads `Grade` events that only the example instruments emit, so it goes to the examples (`examples/conversation/score.py`). The program's verbs (`chat`, `daemon`, `session`, `builder`, `bundle`, `handoff`, `language`) and the packaged interpreter's home (`cli/interpreter.py`) go to substrate-ui. `substrate_home` is no kernel decision (`kernel/constants.py:204-222`, never called by the kernel), so it goes to `substrate/home.py`.
9. **The kernel imports nothing above it.** Its three upward imports today (`kernel/view.py:36`, `kernel/producer.py:89`, `kernel/topology.py:256`), allowed by `ignore_imports` in `pyproject.toml`, are removed by card B4 in stage 3. The model types (`kernel/event.py:427-470`) leave with agent library card A1, which first reads every kernel Event kind that embeds `ModelUsage`.
10. **Following a record ends when its caller says so.** A per-run record holds no lock (`kernel/log/locking.py:7-8`), so the kernel cannot tell that no further run will start. Following takes `until=` from the caller, and the daemon knows whether a session is live. The by-path stream stopping at the first `RunFinalised` is the daemon's fault (`routes_events.py:58-67`), fixed by its one follow route (daemon DM19). The session route already follows past earlier ends.
11. **Tests reach only public names across a repository.** Where a test must inject a fault into the runtime (`Runtime._flush_scheduled`, `_resume_bootstrap`, `registry._run_resume_sync`), the building blocks add a public fault seam in `substrate.testing`, and orchestration adds one in its test support. A test may use private names only of the module it tests, in the same repository.
12. **Per-record source state has one owner; Views derived from it may keep caches.** Only the controller's `RecordView` writes a record's events and rows. The incremental Views kept between frames (`stream_index.ts:329-336`, `record_index.ts:101-108`, `Transcript.tsx:83-90`, `activity.ts:31`) live in `views/` as Views, and read `RecordView`'s arrays. The flat-cost gate at 193,605 envelopes holds either way.
13. **A pane's link stays per pane; a record's stream is one per record.** The window host keeps one stream per record root and fans it out to the panes bound to that record. Main's link table stays keyed by pane (`main.ts:1104`).
14. **Specs follow the code they test.** `build_commits.spec.ts` and `invariants.spec.ts` are Electron main's. The sixteen controller specs among the 32 in `web/reveal/__tests__` and `sdd_send_loss.spec.ts` are the controller's. The window-editor plan's rows for them defer to those layers.
15. **What the size and name checks exclude.** The frozen corpus that the editor gates open as real files (`harness/fixtures/code/tools.py`, 982 lines at 100 columns; `models.py`, 817) is data, so the checks exclude `harness/fixtures/code/`. The modules that build fixtures (`write_session_shapes.py`, which imports the kernel at lines 31-45) are code: they move to `harness/library/` and the checks apply.
16. **Harness code that reaches a product module is listed in one place.** Gates, flows and Node tests import product modules to drive them (`request_deadlines.ts:31-35`, `vm_smoke.ts:14`, `tool_flow.ts:11`, `window_load.ts:47-48`, among others). One generated file, `harness/library/product_imports.json`, lists every allowed product module, and dependency-cruiser reads it. A product card that renames a listed module updates the list in the same commit.
17. **The words a View replaces change in the vocabulary too.** `LENS_CHANGED`, `data-lens-chip`, the page global `__vm` and its `snapshot()` carry "lens" and "snapshot" into gates and records. Their renames are one vocabulary card in the controller stage, with a version bump, and the gates follow in the same commit.
18. **`substrate_boundary.py` is deleted only after every caller outside orchestration has left it.** Those callers are the test harness cards 2a T2A-3, 2a T2A-10, 2b H2b-8 and 2f F9 (`write_session_shapes.py`, `handoff_live.ts`, `prompt_after_change.py`, `topologies_live.ts`, `read_trace.py`, `gen_kinds.py`), and the hand-written file lists in `check_complexity.py:45-53` and `check_dead_code.py:54-67` (test harness 2f F11). Orchestration O-16 waits on all of them.
19. **The toolkit splits by what each tool reads.** `inspect_record` reads any record through the building blocks, so it is an agent-library tool (`agents/tools/record_tools.py`). The six tools that read the session registry, the sessions folder or the application catalog, or start an application's run, are the program's (`orchestration/tools/`).
20. **Generated files are exempt from the size and width checks.** `signals.gen.ts` (1,141 lines), `language_measures.gen.ts` and `signals_gen.py` are written by their generators and edited by no person. The size, width and name checks (test harness part 1 T22) exclude exactly these: `*.gen.ts`, `signals_gen.py`, `harness/library/product_imports.json` and the frozen corpus `harness/fixtures/code/` (ruling 15). Their generators fall under the checks.
21. **Work that must land in one commit is one card.** Building blocks B6 and agent library A1 are one card: B6 alone would delete `ModelUsage` from the kernel before A1 gives it a home. B9 and test harness 2d D13 are one card.
22. **A gate or test that pins today's behaviour lands red before its fix, in a stage of its own.** It goes in as an expected failure: `xfail(strict=True)` for a test, as substrate tests 1-X5 does, and the gate index's `known_failing` set for a gate. The entry names the card that removes it. The fix's card removes the marker, so CI passes in between, and a fix that forgets the marker fails. This applies to test harness 1 T16, 2a T2A-11, 2d D12 and 2d D13. B9 needs D12.
23. **Code that has no use is deleted.** Git keeps every old version of code, so a delete card runs like any other. The kit's rule against deleting files protects the written record (plans, reviews, the BLACKBOARD), not code. `scripts/check_deprecated_preserved.sh` guards `_deprecated/` against deletion in CI; the card that deletes `_deprecated/` deletes that guard with it.
24. **Nothing exists twice.** One rule, one job, one name, one route or one store is written once, in the one place it belongs. Where the code holds two copies of one thing, in one language or two, the copy outside that place is a fault, and the plan deletes it. The plan never moves a second copy, ports it, or keeps two copies equal with a test. The daemon's file listing (`daemon/workspace/listing.py`), a second copy of the service host's `listing.ts`, is deleted by hosts and workspace H-9, after window and editor W11 makes a folder attachment carry its file list from the page. The page's direct path to the daemon (`BrowserSubstrateClient`, `browserFetch`, `browserEvents`), a second copy of the window host's link, is deleted by controller card 10, with the three harnesses that kept the two equal. The flows' own copy of the client (`harness/shakeout/lib/client.ts`) is deleted by test harness 2b H2b-12.

## 7. The contracts between the layers

Each contract runs in CI and in the commit hook. A card that breaks one does not close. Every check that searches files searches `git ls-files` output, never the working tree, so build output (`dist-electron/`, `build/`, `runs/`, `node_modules/`) cannot fail a check.

- **substrate (import-linter, in `pyproject.toml`).**
  - `substrate.kernel` imports nothing else in the package.
  - The library over the kernel imports only the kernel.
  - `substrate.agents` and `substrate.language` import only the building blocks.
  - Nothing in the package imports `examples`, `research` or a name containing `daemon`, `pane` or `substrate-ui`.
  - String loads are banned by a grep for `import_module`, `__import__` and `spec_from_file_location` outside `cli/`. The `importlib` package itself is allowed: `importlib.metadata` and `importlib.resources` load no module by name (`__init__.py:20-21`, `lexicon.py:18`, `measures.py:20`).
  - The "no `daemon` name" rule starts with a baseline of six imports, all in `cli/`, which empties when B17 moves the program's verbs out: `cli/builder.py`, `cli/chat.py`, `cli/daemon.py` and `cli/session.py` import `cli/_daemon.py`, and `cli/chat.py` and `cli/__init__.py` import `cli/daemon.py` (`substrate/scripts/check_package_names.py`, sprint 169).
- **substrate-ui Python (`.importlinter`).**
  - The layers run `server` → `daemon.http` → `daemon.application` → `daemon.process` → `orchestration` → `substrate` (public names only). `daemon.application` holds the `App` the listeners hand each request (daemon plan, check 1). The HTTP code logs and waits through the process code (`exchange.py:20, 22`), so the two are layered, not side by side.
  - `orchestration` imports no `daemon` module.
  - No module outside `tests/` imports `substrate.testing` (import-linter, forbidden contract).
  - No product module imports a name starting `_` from another module (ruling 11). import-linter constrains modules, not imported names, so this is an AST check, `scripts/check_private_imports.py`. A test may import private names of the module it tests.
  - `substrate_boundary.py` does not exist.
- **substrate-ui TypeScript (dependency-cruiser).**
  - The layers run window → editor → views → surface → controller → transport, vocabulary, instrumentation, display settings. `web/instrumentation/` and `web/display_settings/` sit below the controller, which emits through them (`slash.ts:200-201`). `surface/` holds the state that every surface folder reads and none owns: the store, viewer settings, find, the context menu, the Input draft and bar, tiling, a RunRecord's view hook, the appearance modules, the menu commands, the control notes and the find bar (window-editor plan, sections 1.1 and 6).
  - Electron main: `electron/main/` imports no host's internals, only `electron/link/host_protocol.ts`; `preload.ts` imports `electron` and the type of `menu_commands.ts`, and nothing from a host (Electron main plan, check 3).
  - No host imports another host.
  - The host link protocol is a neutral module that the hosts, main and the page import.
  - Gates import only their own folder, their library and a named list of product modules.
- **Every file.** Under 500 lines at 100 columns (`check_file_size.py`). No abbreviated name (`check_names.py`). Prettier at 100 columns. In Python, the commit hooks wrap code, comments and docstrings at 100 (substrate's `scripts/format_staged.sh`) and ruff `W505` checks the comments and docstrings; strings are data and are left alone.
- **The research's findings, as checks.**
  - One route follows a record.
  - One attach in the controller.
  - Only `RecordView` writes per-record source state, and only `Input` writes per-Input state (the turn index, park reason and turn failure; controller plan, card 13). Views derived from either may cache (ruling 12).
  - One save writes a file.
  - No `composite_of`, `childSid` or `runRoot` outside the `ParentLink` module.
  - The kernel holds no model type.
  - Each layer plan's section 3 gives the command for its share of these.
- **Coverage.** `coverage/check_coverage.py` exits 0: every source file has exactly one home.

## 8. The order of work

**The breakdown.** `BREAKDOWN-2026-12-10-master-refactor.md` lists all 382 cards, one line each, in the order to run them: stage, then wave within the stage (a card's wave is one more than the deepest card it needs in the same stage), with each card's plan, kind, needs, files written and checks. `breakdown/build_breakdown.py` rebuilds it from the four parts and fails on a need that names no card, a need that lands in a later stage, or a cycle. A stage marked `*` was assigned by this section's rule where the layer plan was silent. Fields still unknown (`?`) are listed in `breakdown/GAPS-2026-12-10-master-refactor.md`, which the builder writes. Whoever writes the card as a sprint card settles each one, to a card id, a path or a check, or strikes it; the builder fails on a `?` in a card of the active stage or an earlier one, and a review that closes a stage reads GAPS. Two cards entered from the index: building blocks E5 (ruling 1's patterns) and daemon DM25 (the save id for hosts and workspace H-12). A card whose fields and functions already stand in their new homes is a `pointer` row in `breakdown/CHANGES-*`, naming the code, and leaves the built breakdown; its layer plan strikes the text with the same evidence. Cards in one wave that write a common file (the `writes` column) run one after the other. The builder makes each stage's integrator (`test harness 1 T27.n`) need every other card of its stage, so it is the stage's last wave; a card that needs the integrator itself, as `master main-1` does, runs after it.

**Card names.** Several plans number their cards alike (D11, F2, T4), so a card is named with its plan: "daemon DM19", "test harness 2f F2", "substrate tests 1-P3". Each layer plan's order section lists its own cards by the stage below; this table names a card only where another layer depends on it. The command-line verbs of ruling 8 are the building-blocks plan's card B17.

Stages run in order. Within a stage, cards with no dependency on each other may run side by side. A defect's failing gate or test lands before its fix.

| Stage | Cards | Why it is here |
|---|---|---|
| 1. Checks | the check cards each layer plan lists for stage 1 (test harness part 1 T1–T3); test harness 2f F2, which makes `check_code_unchanged.py` pass a rename (today it fails every rename, lines 14-15, 32); the size, width, name and coverage checks with baselines that only shrink; Prettier and `E501` formatting in one commit, checked by F2's check; the suite made safe to run in parallel and the smallest test set per change (section 10) | every later card is graded by these |
| 2. Work that needs no other layer, and the harness library | `lib/window_load.ts` split into the library (test harness 2c T2c.2, T2c.3), because 43 gates in every folder import it; test harness part 1 T4; controller cards 1–14; window and editor M1–M7 and W10; daemon DM1–DM4, the four defects that need no move; Electron main M1–M12, M14, D1, D3, D4, D5; substrate's tests: the cards its two parts list for stage 2 (part 1 `1-P*`, part 2 `2-*`);  Electron main's cards that its plan marks independent | ownership fixes inside one layer |
| 3. Building blocks | test harness 2d D11 first (the packaged smoke's freshness check misses `daemon/` and will miss `orchestration/`); building blocks V1, the vocabulary at 0.8 with its proposal and ratification (hard rule 2), before B9; the public API and `docs/api.md`; `ExternalEvent`; B4 (the kernel's three upward imports); B8 and B9 with the `RunStarted.previous_run_id` bump, after the gates that pin today's behaviour are rewritten (`session_prompt_once_across_restart.ts:94`, `test_append_at_rest_k340.py:122-131`); model types out of the kernel: building blocks B6, which now holds agent library A1 (ruling 21) | everything above stands on the public API |
| 4. Agent library and text measures | agent library A2–A4, A6–A17, A19–A23, A26 (before A25), and A18 and A25 in part (A5, A24 and the rest of A18 and A25 write into orchestration's folders, so they run in stage 5); patterns (ruling 1); `substrate/language/` for the general measures (ruling 3); the research folder | orchestration imports these by public name |
| 5. Orchestration | orchestration O-1; agent library A24 and building blocks B19; O-35, the session package whole, then O-2 onward, which split it, with O-14 before O-13's prompts and the daemon's registry calls in O-8; building blocks L2 (the settings-naming parts of the language catalog into `orchestration/language/`) and building blocks E1 (the examples leave the package), whose homes this stage creates; applications (ruling 2); drivers (ruling 4); the registry split; the session topology split; Run and ParentLink;  substrate's tests that follow the orchestration package | the program's domain gets one home |
| 6. Daemon, then the program's verbs | the program's owners built once in orchestration (O-36a) and held by `App` (O-36), and the turn queue's cap (O-37); the daemon's folders and test support (DM0), process and HTTP modules (DM5, DM6) and route table (DM7); the owners `App` still holds (DM9.4, DM9.5); one routes module per resource, and one follow route by record root (DM13 to DM19, DM26, DM27); `server.py` thin and the tests off `server` (DM21, DM22); building blocks B17, the packaged interpreter's home (ruling 8); the harness callers of the seam (test harness 2a T2A-3, T2A-10; 2b H2b-8; 2f F9, F11); then O-16a, O-16b and O-16, which delete `substrate_boundary.py` (ruling 18); every name made a full word, product before tests: orchestration O-38, the daemon DM28, the building blocks B20, the agent library A27, then O-39, DM29 and substrate tests 2-N1; the stage's integrator last | HTTP over orchestration. Landed before the stage and struck: DM9.1 to DM9.3, DM9.6, DM9.7, DM10, DM11, DM12, DM17 and the `score` half of B17. O-36a and O-36 come before the DM9 cards that remain and before DM0, so that DM0 is a move. O-16 needs every caller gone, among them `server.py`: DM21 and DM22 are in this stage because `server.api` is the boundary's object |
| 7. Hosts and workspace | the service host as the one home of the editor's file operations; the daemon's copies deleted; Workspace id (ruling 7) | needs orchestration's workspace package and the daemon's routes. Order inside the stage: H-14, H-7 and H-8, then daemon DM20, then H-9. The window host sends to the daemon what the service host refuses and every workspace that does not start with `/` (`electron/window_host/main.ts:431`; `toDaemon` at 494, 524, 602 and 627), and DM20 removes the routes that send reaches. DM20 also deletes `harness/file_service_parity.ts`, whose daemon side stops answering with them, so the cards that ran it after H-9 (H-12, H-13, O-18) run `save.spec.ts` |
| 8. Controller | cards 15–21: the Follower (15), the file-changed rule (16), the language view and topology graph by record root (18), the pane registry keyed by record (19), the bound RunRecord (21); the vocabulary card of ruling 17 (`LENS_CHANGED`, `data-lens-chip`, `__vm`, `snapshot()`), with the gates that wait on it | needs the follow and View routes and Run |
| 9. Window, editor and Electron main (Electron main M16 is struck: controller card 22 passed in sprint 182. The five files over 500 lines in `web/editor/` and `web/window/` are split by W12 to W14) | the window store, Binding, the pane tree, the Document, Electron main's remaining cards | needs the controller's bound RunRecord and attach |
| 10. Test harness | the cards each test-harness part lists for stage 10. The four cards that only ran `check_names.py` are one (T14). `harness/gates/electron_main/` and `harness/gates/hosts/` hold 8 files today, made by the cards that split a gate; every other gate stands in `harness/shakeout/` until its folder's card, and a move that changes a path and nothing else says what it buys or the gate stays (test harness part 1, T8). A gate that pins today's behaviour sits in the gate index's `known_failing` set until its fix (ruling 22); each layer's gate folder after its product moves | gates move once |

The research's defects, with the card that fixes each:

| Defect | Fixed by |
|---|---|
| following by path has no cursor or end | daemon DM19, then controller card 15 |
| the by-path stream stops at the first `RunFinalised` | daemon DM19, the one follow route |
| `writeCount` misses a CLI driver's edits | controller card 16 |
| two panes on one record open two streams | controller card 19, with ruling 13's one stream per record in the window host |
| a save in an ended session misses the record | ruling 6: hosts and workspace H-13 lands red in stage 7, then orchestration O-18, after test harness part 1 T16 rewrites `editor_save.ts`, which asserts today's behaviour (lines 16-17, 184, 205) |
| manifest edits reach the record late | O-17, stage 7, after O-18 |
| the polls outlive a closed pane | controller card 8 |
| a child opened from the picker, the records page or a deep link gets a second pane | window and editor W5, D4 |
| a record append that goes unanswered is appended twice | hosts and workspace H-12 |
| a `~` workspace in a manifest is never served | hosts and workspace H-14 |
| four windows of three panes stall (`four_windows_load.ts:54-55`, a comment of 2026-12-05, `6ed9afe0`, written before the page's traffic moved to the window link) | controller card 22, a check first: in Electron the renderer now opens no socket of its own (`reveal.ts:44-45`, `daemon.ts:10-18`), so the card runs the gate at 4 × 3 and writes the fix only for the request the gate names; if that is the page load, the fix is an Electron main card |
| the comment at `daemon/runs/applications.py:108-109` says ending either pair-coding session ends the other, but the end cascades only from parent to child | orchestration O-15 |

The tree of panes by `ParentLink` (window W4) and the eight-pane cap wait for delegation's next design.

## 9. How each card is checked

1. **The plans rest on full reads.** Every layer plan opens with its count of files read in full, and every count is complete. A card that finds the code has changed since its plan was written re-reads the files it touches. If the code contradicts the plan, the card stops, and the plan is amended under principle 8 before work goes on.
2. **A move** passes the moved-lines diff (`git diff --color-moved`) and the comment check. Its callers, tests, baselines and home-registry rows follow in the same commit.
3. **A rewrite** names the specs and gates that drive the code it rewrites. Where no spec covers that code, it writes one first, and its diff is read in full.
4. **Every card** passes the contracts of section 7, the layer's checks, and the tests item 5 picks. Before it closes, the canonical home registry carries its modules, each with its noun, decision and owned state.
5. **A card runs the test files of the code it changed, and no others.** Every card and every stage's end runs one command: `npx tsx scripts/smallest_test_set.ts --base <commit before the work> --run`. It runs the test files the change touched, the test files that import a changed file directly, and a gate only when the gate's own file changed in more than its import lines and comments. Every card that changes a file under `web/controller/`, `web/transport/`, `web/app/` or `web/reveal/` also runs `npx tsx harness/golden_master.ts --compare`, the proof that behaviour is unchanged. A failing gate is fixed, never listed as known failing, unless it was written red under ruling 22. It follows no import chain past the first step: the first version did, and a 47-line daemon change pulled in 91 test files (596 tests, 358 seconds) and the Electron gates (2026-12-10, daemon DM1 to DM4).
6. **The modular refactor's finished moves stay** (chains A, D and F on the branch `modular-refactor`). This plan's cards start from that branch. Round 5's plan is superseded, and its owners tables are checked against this plan before any of them is used.

## 10. Concurrent execution

The plan's cards can run in parallel where two conditions hold: neither waits on the other, and they write no file in common.

**The suite is made safe to run in parallel** (stage 1). Each launch already gets its own `--user-data-dir`, which keys Electron's single-instance lock, and its own `SUBSTRATE_HOME` (`lib/electron.ts:35-68`). The daemon already binds `--port 0` and prints the bound port (`server.py:54, 66`). The stage-1 card adds the rest:
- every launcher passing port 0 and reading the port back;
- a trace folder and run folder per launch;
- the same for `lib/server.ts`, which picks its own port today.

Two worktrees, or two gates in one worktree, then share nothing.

**Each change runs the tests of the code it changed** (section 9, item 5).

**Waves.** After the layer plans are final, one script reads every card's "needs" (its dependencies) and the files it writes (its conflicts). Cards with no dependency between them and no file in common form a wave.
- Each card in a wave runs as a fork in its own worktree, branched from the integration branch.
- The work spans two repositories, and substrate-ui runs its Python through the sibling checkout (`uv run --project ../substrate`, `package.json:10, 41`). So a card gets a pair of worktrees side by side, `substrate` and `substrate-ui`, each on its own card branch from that repository's integration branch. A card that changes both repositories (B9 with its gate rewrites, B17, O-16, every card under ruling 16's list) merges both branches in one step: substrate first, then substrate-ui, under one lock held across both repositories, so no other card's CI runs against a mismatched pair.
- The integration branch takes merges one at a time, with CI after each merge.
- Shared files that many cards touch would collide on every merge: the baselines, `package.json`, the import contracts and the home registry. Each card writes its entries to a file of its own, under `scripts/baselines/entries/<card>.*`, beside the checks that read them (test harness 1 T26), and the checks read all of them. One integrator card per stage folds them back at the stage's end (test harness 1 T27).

## 11. Bringing both branches to `main`

Card `master main-1`, the last card of stage 10, after the stage's integrator. It makes six conditions true or proves them, in the order below, and merges nothing until each has run. The owner of the project names the date; this section says what each date costs.

**Where the branches stand (2026-12-13).** In substrate-ui, `modular-refactor` has 1,308 commits that `main` lacks and `main` has 18 that `modular-refactor` lacks (`git rev-list --count main..modular-refactor` and the reverse); `git diff --shortstat main...modular-refactor` reads 3,264 files, 299,034 insertions and 60,304 deletions, of which Python is 53,414 and 12,880 lines. In substrate, `main` has no commit that `modular-refactor` lacks and `modular-refactor` has 321 (25,308 Python lines added, 70,065 deleted), so its merge is a fast-forward. `main` last moved on 2026-12-11 (substrate-ui, `0d7962b0`) and 2026-12-08 (substrate, `7bc985ca`).

**The conditions.**

1. **A store the installed app wrote opens in the packaged build of the branch, and then in the old app.** Copy the installed app's store (`cp -R` of its `~/.substrate`) to a scratch folder; run the packaged build of the branch (`npm run pack:next`, whose identity keeps its own store, `electron/identity.json`) with `SUBSTRATE_HOME` set to the copy; take a turn in a finished session, which since ruling 6 starts a second run on the same record; quit. The copy then holds records with two runs among its records. Proof: from a checkout of `main` in both repositories, `uv run --project ../substrate substrate replay --level 2 <record>` exits 0 for every record in the copy, and the old app, started on the same copy, lists every session and reads the two-run record's transcript to its last event. The proof is run again after any card that adds a field to a record event: daemon DM25 (stage 7) adds `FileWritten.save_id`.
2. **One daemon to a store.** `server.py:111-116` unlinks `daemon.sock` without asking whether a daemon answers, and the boot scan (`orchestration/registry/catalog.py:36-66`, `registry/record_status.py:36-57`) marks any non-ended session whose last event is not a finalise or a park interrupted, so a second daemon on a store cuts the first one's sessions down. Daemon DM30 makes the second daemon refuse. Proof: `tests/daemon/test_second_daemon_refused.py` passes; by hand, a daemon on a scratch `SUBSTRATE_HOME` with a held session, a second `python3 server.py` on the same folder exits non-zero, and `curl --unix-socket "$SUBSTRATE_HOME/daemon.sock" http://localhost/api/applications` still answers.
3. **One version number for the pair.** `package.json:3` says 1.1.0 on `main` and on `modular-refactor`. substrate's `pyproject.toml:10` says 2.0.0 on both, and its `CHANGELOG.md` stops at 1.1.2 (2026-10-08). The packaged app takes its version from `package.json` and records the kernel's (`electron-builder.config.js:122`). The owner names the number; the card writes it. Proof: `node -p "require('./package.json').version"`, `grep -m1 '^version' ../substrate/pyproject.toml` and the first heading of `../substrate/CHANGELOG.md` print that number, and it is greater than 1.1.0.
4. **Both merges together, substrate first, and both reverted together.** The merges are `--no-ff`, so each is one commit to revert (plan section 10: one lock held across both repositories, substrate first). Proof, on scratch clones before the real merge: after the two merges, `git revert -m 1 <merge>` of substrate-ui and then of substrate leaves each tree equal to its `main` before the merge (`git diff --quiet <main before> HEAD` exits 0), and `git -C ../substrate merge-base --is-ancestor main modular-refactor` exits 0.
5. **The 18 planning commits that only `main` has.** The same changes entered `modular-refactor` under other hashes (`586c89f9` to `26a940f7`, "the master refactor's plan as it stands on main"), and `main` kept moving: `git diff 26a940f7 main -- process/planning` adds 49 lines, 31 of which are not in the branch's text (`git grep -F` of each added line against `modular-refactor` finds no match), among them the "Execution so far" section of `review/REVIEW-2026-12-10-master-refactor-correctness.md` and the card counts 375. `git merge-tree --write-tree --name-only modular-refactor main` reports 24 conflicts, all add/add under `process/planning/`, not 18, and none outside `process/`. Proof: `main` is merged into `modular-refactor` first, as its own commit; for each of the 24 files the branch's text is kept, and each of the 31 lines is either found on the branch or listed with the reason it is dropped; then `git merge-tree --write-tree --name-only modular-refactor main` prints no `CONFLICT`.
6. **90% of the changed lines are covered, on a pull request.** `.github/workflows/ci.yml` runs two steps only when `github.event_name == 'pull_request'`: `uvx diff-cover@12.0.0 ../substrate/coverage.xml --compare-branch=origin/main --fail-under=90` (lines 109-112) and the same over `coverage/lcov.info` for `web/` (lines 186-189), where a changed line in a file no spec imports counts as missing. A push to a branch runs neither, so a branch can be green on every push and fail the one pull request that carries it. Proof: before the pull request opens, both commands run locally against `main` (`--compare-branch=main`) after the suite has written `coverage.xml` and `coverage/lcov.info`, and both exit 0.

**What each date costs.** The card does not choose one. Card counts are the breakdown's rows after sprint 231: stage 6 has 40, stage 7 has 28, stage 8 has 16, stage 9 has 24 and stage 10 has 15.

| Date | Cards still to run on `main` | What `main` carries | What is paid again |
|---|---|---|---|
| Before stage 6 closes | up to 40 of stage 6, and the 83 of stages 7 to 10 | the daemon half-moved: `daemon/app_state.py` with `install_registry`, `substrate_boundary.py` | condition 1 after DM25; every later card is its own pull request with its own 90% (condition 6) |
| After stage 6 | the 83 of stages 7 to 10 | orchestration and the daemon in their final layout; the window host, the page and the tests still in the old layout | condition 1 after DM25 (stage 7); conditions 3 and 4 cover a release that is not the last |
| After stage 10 | none | the whole plan | nothing: each condition runs once, and the one pull request carries 1,308 commits against a single 90% measure, unmeasured today |

At every date the 24 conflicts of condition 5 stand while `main` stays where it is, and each commit added to either side under `process/planning/` adds to them.
