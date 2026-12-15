# Refactor implementation breakdown — edition 1

2026-12-13. Implements the accepted [final definition, edition 2](FINAL-2026-12-13-refactor-r2.md). This is the current complete execution specification, not a replacement architecture. **Planning only: no source implementation, restore, revert, installation or integration is authorized by this document.** Earlier stage-6 dispatch is superseded for this corrective program; already-landed gains are retained, and unmerged branches remain held.

## What the history audit changes

We are reversing several placement decisions, not rewinding the system. No inspected whole commit is safe to revert as a unit against the accepted target. The useful inexpensive operation is a mechanical inverse move using current bytes, followed by the exact import/resource changes. Do not implement the same operation as dozens of model-authored rewrites.

The audit examined both repositories. Eighteen example resource blobs (15 manifests/bundle files and three wizard templates) are identical to their pre-transfer revisions. Their exact old/current paths, revision and SHA-256 are in `implementation-r1/RESTORATION-CHECKS.tsv`. Two example factories have unchanged executable AST after excluding imports/docstrings; the third also retains the public `verdict_passed` helper rename. Current factories are therefore the source of truth for relocation; historical source is evidence and fallback, not a mandate to overwrite current files.

`HISTORY-EVIDENCE.tsv` records 33 specific historical decisions/commits, retention reasons and whole-revert risks. In particular, moving examples out also removed obsolete registry/CLI behavior; moving applications also changed daemon routes and launch infrastructure; moving the session also moved product tests/data. Reverting those commits would undo more than the rejected placement. Bus/firing/supervisor extraction, record-damage safeguards, session behavior fixes and standard Electron/web/editor work stay.

| Operation | Selection |
|---|---|
| Keep current implementation | Default for retained code, including the working engine, record safeguards and standard application architecture. |
| Reverse historical placement | Public examples and reusable graph collection; use current bytes at the accepted destination. |
| Restore public ownership | Selected example factories, manifests, bundles and templates currently in UI. No wholesale application/session transfer. |
| Copy preserved historical data | Four JSONL reply datasets into UI test fixtures; leave archival originals in place. |
| Extract/rename | Only the explicit symbol ledger, Bus names and session conceptual pieces. |
| Add new behavior/API | Only accepted typed builder and specified resource/development-package behavior; no new runtime or demo program. |
| Whole-commit revert | None selected. Any new proposal must name exact parent/commit, resulting file set, dependents, lost fixes and baseline proof before it can replace an operation. |

## How the work is packaged

There are **8 epics and 35 sprints**, with a finite role-based file scope. All 25,827 baseline paths and 29 new destinations have an operation row. The 1,040 changed/new rows have a primary sprint; retain rows are explicit no-edit preservation scope. Move/reference work is consolidated into one deterministic paired transaction, rather than one tiny card per renamed file.

Small semantic builders own a single concept. Mechanical relocation, coordinated caller edits and verification gates are deliberate multi-file units: splitting a package move into independent micro-edits would obscure its atomic dependency. This is the explicit task-specific exception to the kit's two-file sweet spot; it does not authorize unrelated changes. Shared files have ordered stage owners in SPRINT-SCOPE, not simultaneous writers.

Every builder gets the original `sdd-kit-3/AGENTS.md`, this program's accepted architecture and its own card, exact scope rows, relevant symbol/resource mappings, actual source and preservation evidence. The original methodology is never replaced by a supervisor paraphrase. Builder size is chosen according to reasoning burden, not file count: small for byte moves/resource substitutions and simple extractions, standard for APIs/import graphs/resources and package behavior, supervisor for the transaction and gates. Inspect the available model catalog at dispatch; select a smaller supported model where appropriate, increase size when diagnosed failures justify it, and decrease after consistent clean work. No model name or implementation agent is dispatched by this plan.

## Integration strategy: keep the daily driver working

The accepted paired HEADs remain untouched as the baseline and usable application. Execution creates a separate paired staging checkout with isolated environments and state. Existing dirty and untracked work is inventoried and preserved, never reset or cleaned away. The migration is assembled there; no half-moved package or temporary compatibility shim is integrated into the working pair.

R2-011 applies the path/reference transaction. Following cards fill the selected symbol/resource/API changes at their final paths. Those intermediate staging states are explicitly not claimed to run: a card can be **prepared**, but cannot close on a parse-only check when its behavior proof is pending. R2-057 is the first coherent runnable-source seal. CHECKPOINTS.tsv explicitly allows only the five later-created test/doc artifacts to be absent there; at 065 only the three later architecture documents may remain pending, and 071 allows no pending artifact. No missing existing code/resource is exempt. After the final library edits, 057 explicitly refreshes UI's non-editable library installation and verifies source-tree/wheel provenance before building the runtime and running imports. Any later library-source change invalidates that installation and requires a new refresh. Behavioral/install/mounted gates then establish the coherent paired result. The final supervisor integrates only that verified pair after authorization. Private scratch checkpoints can capture progress; they are not releasable milestones.

If a scope contradiction is found, stop that dependent unit and produce a new complete specification edition. Repair implementation mistakes inside the already-specified owning card. Do not silently expand the architecture, weaken tests, or use the old master-refactor queue to fill gaps.

## Epic breakdown

| Epic | Outcome | Sprints | Gate |
|---|---|---|---|
| E0 — preservation and history | Fixed baseline, retained behavior/data and exact restoration evidence | 001–002 | No reset/revert needed; capture before observations and dirty work |
| E1 — mechanical transaction | Reproducible current-blob relocation and exact caller mapping | 010–011 | Complete manifest accounting in isolated staging; no source rewrite |
| E2 — public library pieces | Context/predicate homes, Bus names, public facades and typed builder | 020–024 | Same execution representation, root API and builder equivalence |
| E3 — session topology pieces | Events, bus setup, producers, predicates, views, triggers and termination | 030–034 | Same graph, factories, config and Runtime calls |
| E4 — correct ownership/resources | Public example launch adapters and UI language with preserved inputs | 040–044 | Catalog behavior, resource lookup and 1200-reply language coverage |
| E5 — installed local package | UI environment, launch/build roots, wheel boundary and dependency guards | 050–057 | Complete tree imports/installs, finite diff and package scope |
| E6 — behavioral equivalence | Library, session, installed-package and mounted-application proof | 060–065 | No unexplained behavior/record/fingerprint differences |
| E7 — explanation and verified integration | Public/product docs and paired commit/evidence handoff | 070–071 | Only validated pair integrated; no automatic public release |

## Sprint-by-sprint specification

The linked cards give scope, original context, prerequisites, finite write permissions, preservation/signal contract, verification and handoff. `SPRINTS.tsv` is the dependency table. A named test command is future verification, not evidence that it ran during this planning turn.

| Sprint | Epic | Task | Prerequisites | Builder |
|---|---|---|---|---|
| [R2-001](implementation-r1/cards/R2-001.md) | E0 | Freeze the accepted pair and preservation evidence | accepted definition | supervisor |
| [R2-002](implementation-r1/cards/R2-002.md) | E0 | Confirm selective restoration manifest | R2-001 | small |
| [R2-010](implementation-r1/cards/R2-010.md) | E1 | Prepare deterministic relocation and verification tools | R2-002 | standard |
| [R2-011](implementation-r1/cards/R2-011.md) | E1 | Apply the paired relocation transaction | R2-010 | supervisor |
| [R2-020](implementation-r1/cards/R2-020.md) | E2 | Extract context and predicate declarations | R2-011 | standard |
| [R2-021](implementation-r1/cards/R2-021.md) | E2 | Expose Bus append-cycle names | R2-011 | standard |
| [R2-022](implementation-r1/cards/R2-022.md) | E2 | Install public package facades | R2-020,R2-023 | standard |
| [R2-023](implementation-r1/cards/R2-023.md) | E2 | Add typed builder over the existing Topology | R2-011 | standard |
| [R2-024](implementation-r1/cards/R2-024.md) | E2 | Prove builder equivalence | R2-023 | standard |
| [R2-030](implementation-r1/cards/R2-030.md) | E3 | Extract session producer assembly | R2-011 | standard |
| [R2-031](implementation-r1/cards/R2-031.md) | E3 | Extract session termination | R2-030 | small |
| [R2-032](implementation-r1/cards/R2-032.md) | E3 | Extract reusable session predicates | R2-031 | small |
| [R2-033](implementation-r1/cards/R2-033.md) | E3 | Make session bus setup explicit | R2-032 | standard |
| [R2-034](implementation-r1/cards/R2-034.md) | E3 | Reconnect session assembly consumers | R2-033 | standard |
| [R2-040](implementation-r1/cards/R2-040.md) | E4 | Preserve launch catalog across repository ownership | R2-011 | standard |
| [R2-041](implementation-r1/cards/R2-041.md) | E4 | Preserve bundles and wizard resources | R2-040 | standard |
| [R2-042](implementation-r1/cards/R2-042.md) | E4 | Relocate language resource access | R2-011 | small |
| [R2-043](implementation-r1/cards/R2-043.md) | E4 | Reconnect language tests to preserved datasets | R2-042 | small |
| [R2-044](implementation-r1/cards/R2-044.md) | E4 | Reconnect public example resource tests | R2-011 | standard |
| [R2-050](implementation-r1/cards/R2-050.md) | E5 | Create UI-owned dependency environment | R2-011 | standard |
| [R2-051](implementation-r1/cards/R2-051.md) | E5 | Add local library refresh command | R2-050 | small |
| [R2-052](implementation-r1/cards/R2-052.md) | E5 | Use UI environment in launchers and checks | R2-051 | standard |
| [R2-053](implementation-r1/cards/R2-053.md) | E5 | Preserve packaged local-wheel boundary | R2-052,R2-021,R2-022,R2-024,R2-034,R2-041,R2-043,R2-044 | standard |
| [R2-054](implementation-r1/cards/R2-054.md) | E5 | Include new UI roots in application packaging | R2-052 | small |
| [R2-055](implementation-r1/cards/R2-055.md) | E5 | Install dependency contracts | R2-034,R2-040,R2-042,R2-050 | standard |
| [R2-056](implementation-r1/cards/R2-056.md) | E5 | Update checker roots and remaining static consumers | R2-053,R2-054,R2-055 | standard |
| [R2-057](implementation-r1/cards/R2-057.md) | E5 | Seal the complete transformed pair | R2-021,R2-022,R2-024,R2-034,R2-041,R2-043,R2-044,R2-053,R2-054,R2-055,R2-056 | supervisor |
| [R2-060](implementation-r1/cards/R2-060.md) | E6 | Verify library execution and records | R2-057 | standard |
| [R2-061](implementation-r1/cards/R2-061.md) | E6 | Verify session and language behavior | R2-060 | standard |
| [R2-062](implementation-r1/cards/R2-062.md) | E6 | Prove independently installed public library | R2-060 | standard |
| [R2-063](implementation-r1/cards/R2-063.md) | E6 | Prove installed library drives the session | R2-061,R2-062 | standard |
| [R2-064](implementation-r1/cards/R2-064.md) | E6 | Observe mounted desktop behavior | R2-063 | standard |
| [R2-065](implementation-r1/cards/R2-065.md) | E6 | Close compatibility and preserved-byte proof | R2-064 | supervisor |
| [R2-070](implementation-r1/cards/R2-070.md) | E7 | Publish coherent public/product explanations | R2-065 | standard |
| [R2-071](implementation-r1/cards/R2-071.md) | E7 | Integrate verified pair and close program | R2-070 | supervisor |

## Exact scope and acceptance artifacts

- `FILE-OPERATIONS.tsv`: complete source/destination/action ledger plus chosen history-aware method and primary sprint. It includes every keep row, so preservation is as explicit as transformation.
- `SPRINT-SCOPE.tsv`: exact file-role rows for each sprint. A file can have a move owner, then a symbol owner, then a resource owner. That is sequential ownership, not permission for concurrent edits.
- `HISTORY-EVIDENCE.tsv`: audited commits, why their gains remain, which placements are reversed, and why whole reverts are unsafe.
- `RESTORATION-CHECKS.tsv`: 18 actually compared historical/current blobs and their SHA-256 values.
- `SPRINTS.tsv`, `cards/`: the 35 scoped units and dependency graph.
- `CHECKPOINTS.tsv`: exact phase-specific pending artifacts; final integration has no exemptions.
- `COVERAGE.json`: planning accounting, not runtime evidence.

The accepted final-state-r2 SYMBOL-MOVES, MODULE-MOVES, REFERENCE-UPDATES, RESOURCE-EDITS and RESOURCE-COPIES remain authoritative inputs. FILE-OPERATIONS does not change their destinations. Reference matches in historical document editions, runbooks, memory snapshots and previous blackboard entries are review evidence, not automatic edit instructions. Keep their content, put current explanations into the three selected new architecture documents and current indexes, and append closure entries to blackboards. This applies even where the coarse accepted file ledger labels a file edit_references.

New execution-only tools and evidence are confined to `process/refactor/` and `runs/refactor/definition-r2/`; they are not unlisted product architecture.

Baseline signal vocabulary comes from the actual repositories: Substrate process/signals/current.json and UI web/vocabulary/signals/versions/current.json. No fictitious planning tags are emitted. Refactoring preserves existing signals; actual before/after captures and stated artifact assertions provide the evidence. Model self-report alone cannot close a card.

Validation commands run in isolated checkouts/environments. Network/live-model-dependent checks record their required service; they cannot be represented as passed when skipped. Existing baseline failures remain explicit. Do not run broad model/network experiments simply because examples have moved. The goal is preservation and package independence, not redesigning the examples during verification.

## Planning status

Architecture edition 2 was accepted by the Architect. This breakdown accounts for its changed/new file rows and confirms the selected historical reversals without executing them. Source work is still paused. The remaining planning review should challenge dependencies, overlapping ownership, missing resource/command edits and whether the verification actually proves the intended unchanged behavior; it must not redesign the accepted layout during dispatch.
