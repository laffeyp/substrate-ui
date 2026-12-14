# Target correctness review and disposition

2026-12-13. Fresh read-only adversarial reviewer assessed TARGET r1 with the original SDD handoff, README, synthesis, concept map and file/module ledgers. The review scope was refactor correctness, explicitly not methodology compliance. No implementation files changed.

| Finding | Evidence independently checked by supervisor | Disposition |
|---|---|---|
| P1: relative-import edits absent from six retained-file rows | composition.py, replay.py, views.py, testing.py, conformance/record_checks.py and conformance/run_checks.py import removed kernel or record_views namespaces relatively | Accepted. r2 derives resolved AST import targets, includes these files in REFERENCE-UPDATES and marks edit_references. |
| P2: moved example tests derive resources from their old physical location | examples/tests/test_golden_master.py:44, test_examples_through_the_command_line.py:22, test_topology_pressure.py:30–35 | Accepted. Explicit installed-package locators added to RESOURCE-EDITS and target prose; independent ten-record discovery/count retained. |
| Supervisor: CLI/example prohibition, exhaustive old session layers and UI packaging cannot be fixed by one namespace substitution | substrate pyproject import contracts; UI .importlinter; electron-builder.config.js files/asarUnpack; package.json mypy roots | Accepted. Complete replacement import-contract artifacts plus explicit two-package build/resource edits in r2. |
| Reviewer caution: ordinary module relocation does not itself justify changed producer fingerprints | kernel/run_manifest.py records factory __qualname__ | Accepted. r2 requires name/nesting preservation and forbids broad normalization or repinning to hide differences. |

The reviewer found the Ctx/Predicate split viable: Ctx needs no Trigger; context -> predicate -> trigger avoids a new type cycle. The inspected session graph did not depend on the launch catalog or daemon; resource lookup into the launch package remains viable with an empty initializer. The proposed demo commands can use existing zero-argument factories and replay; no alternate engine is needed.

Limits: no transformed-tree, installed-wheel, resume, Electron or web runtime proof occurred. The reviewer reported a read-only strict mypy check passing on principal existing example modules; that is not a test of the proposed moved tree. The correction artifacts are submitted for a focused follow-up review. Path coverage is not behavioral proof.
