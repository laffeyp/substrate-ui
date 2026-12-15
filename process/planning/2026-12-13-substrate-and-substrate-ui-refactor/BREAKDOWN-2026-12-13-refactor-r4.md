# Refactor implementation breakdown — edition 4

2026-12-14. Implements the corrected [final definition, edition 4](FINAL-2026-12-13-refactor-r5.md). This complete corrected execution specification incorporates the full-review findings and supersedes breakdown edition 2. It is paired with definition edition 4, not a patch list to apply to old cards. **Planning only: no source implementation, restore, revert, installation or integration is authorized by this document.** Earlier stage-6 dispatch is superseded for this corrective program; already-landed gains are retained, and unmerged branches remain held.

## What the history audit changes

We are reversing several placement decisions, not rewinding the system. No inspected whole commit is safe to revert as a unit against the accepted target. The useful inexpensive operation is a mechanical inverse move using current bytes, followed by the exact import/resource changes. Do not implement the same operation as dozens of model-authored rewrites.

The audit examined both repositories. Eighteen example resource blobs (15 manifests/bundle files and three wizard templates) are identical to their pre-transfer revisions. Their exact old/current paths, revision and SHA-256 are in `implementation-r4/RESTORATION-CHECKS.tsv`. Two example factories have unchanged executable AST after excluding imports/docstrings; the third also retains the public `verdict_passed` helper rename. Current factories are therefore the source of truth for relocation; historical source is evidence and fallback, not a mandate to overwrite current files.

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

There are **8 epics and 36 planned sprints plus the Architect-requested UI-HIDDEN correction**, with a finite role-based file scope. All 25,827 baseline paths and 34 new destinations have an operation row. The 1,036 changed/new rows have a primary sprint; retain rows are explicit no-edit preservation scope. Move/reference work is consolidated into one deterministic paired transaction, rather than one tiny card per renamed file.

Small semantic builders own a single concept. Mechanical relocation, coordinated caller edits and verification gates are deliberate multi-file units: splitting a package move into independent micro-edits would obscure its atomic dependency. This is the explicit task-specific exception to the kit's two-file sweet spot; it does not authorize unrelated changes. Shared files have ordered stage owners in SPRINT-SCOPE, not simultaneous writers.

Execution builders receive only the original `sdd-kit-3/AGENTS.md` and their sprint card. Cards contain the exact scope, required transformations, preservation constraints and checks. Scoped source and immediate interfaces are working material, not additional planning reading. The supervisor retains architecture, history, blackboards, working agreements, global ledgers, scheduling and acceptance context. This explicit Architect direction overrides the kit’s broader session-start reading for delegated execution builders. Dispatch uses a fresh context without inherited planning conversation; repository locations and interpreter bindings belong in the card. Missing facts return to the supervisor for a bounded card clarification.

Builder size is chosen according to reasoning burden, not file count: small for byte moves/resource substitutions and simple extractions, standard for APIs/import graphs/resources and package behavior, supervisor for the transaction and gates. Inspect the available model catalog at dispatch; select a smaller supported model where appropriate, increase size when diagnosed failures justify it, and decrease after consistent clean work. No model name or implementation agent is dispatched by this plan. Broad cross-program sweeps R3-056 and R3-070 remain supervisor-owned; their global inputs are not builder briefing material. Stable R3 sprint IDs retain their scope except the explicitly incorporated executable-test/marker corrections. UI-HIDDEN owns the bounded harness visibility change and precedes remaining mounted validation. No broad behavior redesign is authorized.

## Integration strategy: keep the daily driver working

The accepted paired HEADs remain untouched as the baseline and usable application. Execution creates a separate paired staging checkout with isolated environments and state. Existing dirty and untracked work is inventoried and preserved, never reset or cleaned away. The migration is assembled there; no half-moved package or temporary compatibility shim is integrated into the working pair.

R3-011 applies the path/reference transaction. Following cards fill the selected symbol/resource/API changes at their final paths. Those intermediate staging states are explicitly not claimed to run: a card can be **prepared**, but cannot close on a parse-only check when its behavior proof is pending. R3-057 is the first coherent runnable-source seal. CHECKPOINTS.tsv explicitly allows only the five later-created test/doc artifacts to be absent there; at 065 only the three later architecture documents may remain pending, and 071 allows no pending artifact. No missing existing code/resource is exempt. After the final library edits, 057 explicitly refreshes UI's non-editable library installation and verifies source-tree/wheel provenance before building the runtime and running imports. Any later library-source change invalidates that installation and requires a new refresh. Behavioral/install/mounted gates then establish the coherent paired result. R3-058 preserves the installed-app update command as the explicit guarded wheel-based signed full-bundle replacement specified in FINAL-r4; its disposable regression proof and real candidate gate precede 057. The final supervisor integrates only the verified pair after authorization. Private scratch checkpoints can capture progress; they are not releasable milestones.

If a scope contradiction is found, stop that dependent unit and produce a new complete specification edition. Repair implementation mistakes inside the already-specified owning card. Do not silently expand the architecture, weaken tests, or use the old master-refactor queue to fill gaps.

## Epic breakdown

| Epic | Outcome | Sprints | Gate |
|---|---|---|---|
| E0 — preservation and history | Fixed baseline, retained behavior/data and exact restoration evidence | 001–002 | No reset/revert needed; capture before observations and dirty work |
| E1 — mechanical transaction | Reproducible current-blob relocation and exact caller mapping | 010–011 | Complete manifest accounting in isolated staging; no source rewrite |
| E2 — public library pieces | Context/predicate homes, Bus names, public facades and typed builder | 020–024 | Same execution representation, root API and builder equivalence |
| E3 — session topology pieces | Events, bus setup, producers, predicates, views, triggers and termination | 030–034 | Same graph, factories, config and Runtime calls |
| E4 — correct ownership/resources | Public example launch adapters and UI language with preserved inputs | 040–044 | Catalog behavior, resource lookup and 1200-reply language coverage |
| E5 — installed local package | UI environment, launch/build roots, wheel boundary and dependency guards | 050–058; 058 precedes 057 | Complete tree imports/installs, finite diff and package scope |
| E6 — behavioral equivalence | Library, session, installed-package and mounted-application proof | 060–065 | No unexplained behavior/record/fingerprint differences |
| E7 — explanation and verified integration | Public/product docs and paired commit/evidence handoff | 070–071 | Only validated pair integrated; no automatic public release |

## Sprint-by-sprint specification

The linked cards give scope, prerequisites, finite write permissions, exact task instructions, preservation constraints, verification and handoff. `SPRINTS.tsv` is the dependency table. A named test command is future verification, not evidence that it ran during this planning turn.

| Sprint | Epic | Task | Prerequisites | Builder |
|---|---|---|---|---|
| [R3-001](implementation-r4/cards/R3-001.md) | E0 | Freeze the accepted pair and preservation evidence | corrected definition; implementation authorization | supervisor |
| [R3-002](implementation-r4/cards/R3-002.md) | E0 | Confirm selective restoration manifest | R3-001 | small |
| [R3-010](implementation-r4/cards/R3-010.md) | E1 | Prepare deterministic relocation and verification tools | R3-002 | standard |
| [R3-011](implementation-r4/cards/R3-011.md) | E1 | Apply the paired relocation transaction | R3-010 | supervisor |
| [R3-020](implementation-r4/cards/R3-020.md) | E2 | Extract context and predicate declarations | R3-011 | standard |
| [R3-021](implementation-r4/cards/R3-021.md) | E2 | Expose Bus append-cycle names | R3-011 | standard |
| [R3-022](implementation-r4/cards/R3-022.md) | E2 | Install public package facades | R3-020,R3-023 | standard |
| [R3-023](implementation-r4/cards/R3-023.md) | E2 | Add typed builder over the existing Topology | R3-011 | standard |
| [R3-024](implementation-r4/cards/R3-024.md) | E2 | Prove builder equivalence | R3-023 | standard |
| [R3-030](implementation-r4/cards/R3-030.md) | E3 | Extract session producer assembly | R3-011 | standard |
| [R3-031](implementation-r4/cards/R3-031.md) | E3 | Extract session termination | R3-030 | small |
| [R3-032](implementation-r4/cards/R3-032.md) | E3 | Extract reusable session predicates | R3-031 | small |
| [R3-033](implementation-r4/cards/R3-033.md) | E3 | Make session bus setup explicit | R3-032 | standard |
| [R3-034](implementation-r4/cards/R3-034.md) | E3 | Reconnect session assembly consumers | R3-033 | standard |
| [R3-040](implementation-r4/cards/R3-040.md) | E4 | Preserve launch catalog across repository ownership | R3-011 | standard |
| [R3-041](implementation-r4/cards/R3-041.md) | E4 | Preserve bundles and wizard resources | R3-040 | standard |
| [R3-042](implementation-r4/cards/R3-042.md) | E4 | Relocate language resource access | R3-011 | small |
| [R3-043](implementation-r4/cards/R3-043.md) | E4 | Reconnect language tests to preserved datasets | R3-042 | small |
| [R3-044](implementation-r4/cards/R3-044.md) | E4 | Reconnect public example resource tests | R3-011 | standard |
| [R3-050](implementation-r4/cards/R3-050.md) | E5 | Create UI-owned dependency environment | R3-011,R3-044 | standard |
| [R3-051](implementation-r4/cards/R3-051.md) | E5 | Add local library refresh command | R3-050 | small |
| [R3-052](implementation-r4/cards/R3-052.md) | E5 | Use UI environment in launchers and checks | R3-051 | standard |
| [R3-053](implementation-r4/cards/R3-053.md) | E5 | Preserve packaged local-wheel boundary | R3-052,R3-021,R3-022,R3-024,R3-034,R3-041,R3-043,R3-044 | standard |
| [R3-054](implementation-r4/cards/R3-054.md) | E5 | Include new UI roots in application packaging | R3-052 | small |
| [R3-055](implementation-r4/cards/R3-055.md) | E5 | Install dependency contracts | R3-034,R3-040,R3-042,R3-050 | standard |
| [R3-056](implementation-r4/cards/R3-056.md) | E5 | Update checker roots and remaining static consumers | R3-053,R3-054,R3-055 | supervisor |
| [R3-058](implementation-r4/cards/R3-058.md) | E5 | Preserve the installed-app update command | R3-053,R3-054 | standard |
| [R3-057](implementation-r4/cards/R3-057.md) | E5 | Seal the complete transformed pair | R3-021,R3-022,R3-024,R3-034,R3-041,R3-043,R3-044,R3-053,R3-054,R3-055,R3-056,R3-058 | supervisor |
| [R3-060](implementation-r4/cards/R3-060.md) | E6 | Verify library execution and records | R3-057 | standard |
| [R3-061](implementation-r4/cards/R3-061.md) | E6 | Verify session and language behavior | R3-060 | standard |
| [R3-062](implementation-r4/cards/R3-062.md) | E6 | Prove independently installed public library | R3-060 | standard |
| [R3-063](implementation-r4/cards/R3-063.md) | E6 | Prove installed library drives the session | R3-061,R3-062 | standard |
| [R3-064](implementation-r4/cards/R3-064.md) | E6 | Observe mounted desktop behavior | R3-063 | standard |
| [R3-065](implementation-r4/cards/R3-065.md) | E6 | Close compatibility and preserved-byte proof | R3-064 | supervisor |
| [R3-070](implementation-r4/cards/R3-070.md) | E7 | Publish coherent public/product explanations | R3-065 | supervisor |
| [R3-071](implementation-r4/cards/R3-071.md) | E7 | Integrate verified pair and close program | R3-070 | supervisor |

## Exact scope and acceptance artifacts

- `FILE-OPERATIONS.tsv`: complete source/destination/action ledger plus chosen history-aware method and primary sprint. It includes every keep row, so preservation is as explicit as transformation.
- `SPRINT-SCOPE.tsv`: exact file-role rows for each sprint. A file can have a move owner, then a symbol owner, then a resource owner. That is sequential ownership, not permission for concurrent edits.
- `HISTORY-EVIDENCE.tsv`: audited commits, why their gains remain, which placements are reversed, and why whole reverts are unsafe.
- `RESTORATION-CHECKS.tsv`: 18 actually compared historical/current blobs and their SHA-256 values.
- `SPRINTS.tsv`, `cards/`: the 36 scoped units and dependency graph.
- `CHECKPOINTS.tsv`: exact phase-specific pending artifacts; final integration has no exemptions.
- `COVERAGE.json`: planning accounting, not runtime evidence.

The accepted final-state-r4 SYMBOL-MOVES, MODULE-MOVES, REFERENCE-UPDATES, RESOURCE-EDITS and RESOURCE-COPIES remain authoritative inputs. FILE-OPERATIONS does not change their destinations. Reference matches in historical document editions, runbooks, memory snapshots and previous blackboard entries are review evidence, not automatic edit instructions. Keep their content, put current explanations into the three selected new architecture documents and current indexes, and append closure entries to blackboards. This applies even where the coarse accepted file ledger labels a file edit_references.

The exact resource instructions include the child-process application root, top-level module isolation, globally ordered manifest catalog, two executable fixture import exceptions, shared-store installed provenance, CI coverage cwd and .venv exclusion, production import-gate classification and actual UI interpreter parity. R3-022 owns the minimal builder API heading before the enforcing test; R3-070 only completes the broader narrative. R3-060 provisions the library dev extra and includes research/tests. These are ordinary requirements of their owning cards, not findings that builders must rediscover.

Every baseline and target UI observation uses its own matching installed wheel. R3-001 prepares a disposable baseline UI interpreter without changing baseline source or requiring it to adopt the new project file. R3-050 first regenerates the library lock after the dev-extra change, then prepares the separate UI lock; R3-050/051 establish target UI's non-editable environment. Both locked bootstraps must agree with their own metadata. R3-057 refreshes the final package and verifies source/content provenance; an older installed snapshot cannot satisfy later UI gates.

New execution-only tools and evidence are confined to `process/refactor/` and `runs/refactor/definition-r3/`; they are not unlisted product architecture.

Baseline signal vocabulary comes from the actual repositories: Substrate process/signals/current.json and UI web/vocabulary/signals/versions/current.json. No fictitious planning tags are emitted. Refactoring preserves existing signals; actual before/after captures and stated artifact assertions provide the evidence. Model self-report alone cannot close a card.

Validation commands run in isolated checkouts/environments. Network/live-model-dependent checks record their required service; they cannot be represented as passed when skipped. Existing baseline failures remain explicit. Do not run broad model/network experiments simply because examples have moved. The goal is preservation and package independence, not redesigning the examples during verification.

## Planning status

Architecture edition 2 established the accepted shape; complete edition 4 and this breakdown incorporate the full correctness review without changing that library/application model. All eleven findings and two assurance gaps have concrete requirements, file scopes and proof obligations. Historical editions/reports remain evidence only. The sole current execution input is this paired document set and its matching tables/cards.

This is a complete specification, not completed implementation. Final recheck results and limitations are recorded with the current set. Actual imports, package builds/signing, compatibility and mounted behavior must still pass during authorized execution. No source mutation, revert, package install or app update occurred while producing these documents.

## Execution correction incorporated in this edition

UI-HIDDEN implements the Architect's hidden-default/optional-monitoring instruction and requires rebuild of the packaged candidate before final packaged checks. The executable record-catalog test is imports-only; the language test package marker preserves pytest collection. The full file/sprint tables include these operations, so no separate findings list must be applied. Execution outcomes remain in the run evidence; historical static-review receipts copied from edition 3 are not new validation results.
