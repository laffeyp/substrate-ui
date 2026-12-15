# Refactor follow-up acceptance

2026-12-14. **COMPLETE AND MERGED.** [PR #18](https://github.com/laffeyp/substrate-ui/pull/18) merged through GitHub at `be97900540476bdd9434c3d27066cfab4b77b0b4`, after all current-head checks passed. Both local main checkouts were pulled. The merged tree matched tested commit `4ef5694e`; no product release or installation was performed.

## Delivered shape

All 166 original session files are accounted for by [MOVES.tsv](MOVES.tsv). The [exact target](TARGET-FILES.txt) contains 177 files, including new initializers, responsibility splits and the typed session dependency protocol. A filesystem comparison passes with no missing or extra source/resource files. The session root has six Python files: initializer, topology definition, topology configuration, events, predicates and termination.

`bus.py` is gone. Runtime construction/budget lives in `turn_execution/runtime_setup.py`; external-event admission lives in `events.py`. Program-wide setup/shutdown moved to `daemon/application_services/`; Sessions consumes a typed protocol and imports no daemon. Run specification, report writing and topology fragment are separate files. Driver response execution no longer owns the current-record helper. Trigger/producer/view helpers and application features have the specified cohesive homes.

## Preservation

- All 43 moved resource files are byte-identical, including prompts, guidance, skills, review styles and language data.
- All 566 original top-level function/class definitions are accounted for. 556 have identical ASTs. The ten differences were reviewed individually: import paths, resource paths or the Sessions program annotation; no computation/control-flow change.
- Four affected quality-baseline inventories retain identical finding counts, function complexities and allowances. Their locations changed; no quality/coverage threshold was lowered.
- Removed 143 orphan bytecode files and 55 retired empty directories. Current valid bytecode remains ordinary ignored build output.
- Substrate's repository is unchanged. Development/release package-boundary work remains separate.

Evidence: [source preservation](evidence/source-preservation.json), [quality baselines](evidence/quality-baselines.json), [cache cleanup](evidence/cache-cleanup.json), [app smoke](evidence/app-smoke.json).

## Validation

| Check | Final result |
|---|---|
| Pre-change Python baseline | 2,316 passed; 11 skipped; 28 live-model deselections |
| Final Python suite under branch coverage | 2,316 passed; 11 skipped; 28 live-model deselections; exit 0 |
| Total coverage, existing report gate | 82% at configured display precision; exit 0 |
| Changed-line coverage against origin/main | Existing 90% gate passed; no exception |
| Import-linter | 44 contracts kept, zero broken; exhaustive package membership and existing dependency restrictions |
| Independent module imports | Included in full suite; explicit target inventory retained, including launch inventory |
| mypy | 189 source files checked successfully |
| npm build | Passed (TypeScript, mypy, eslint, Vite) |
| Normal pre-commit hooks | Passed, including signals, imports, size/complexity/names, dead code and secrets |
| Source app smoke, hidden | Real model turn parked; transcript and topology graph populated; daemon stopped on quit |
| Fresh signed packaged app smoke, hidden | Same behavior passed with bundled Python; driver roster discovered; no missing imports |

Commands and raw logs are retained locally in `runs/session-organization/implementation/`. Source and packaged smoke used `SUBSTRATE_TEST_SHOW_WINDOWS=0 SUBSTRATE_TEST_DESKTOP=0 SUBSTRATE_UI_DEBUG=0`. Packaging rebuilt the Python runtime and signed the local app; notarization, installation and publication were not performed. Live-driver/performance opt-in tests and native desktop-focus behavior remain outside this acceptance; the two real-model smoke runs are explicitly included.

## Error correction during execution

The move ledger initially retained four older folder prefixes that disagreed with the prose tree. They were corrected to the specified nested session-management and session-records homes. Checks also caught a module-alias rewrite and relative path construction in tests. Those callers were corrected without removing assertions or reducing resource/test enumeration. A complete rerun then matched the original pass/skip/deselection counts. Historic fixture bytes and prior planning editions remain preserved.

F1/F2/F3 artifact contracts pass. No signal vocabulary change or new emission was required. The observation contract is supported by the hidden source and packaged model runs. The close distinguishes static file/AST proof from behavioral test evidence; no pending follow-up implementation item remains in this card.

## GitHub merge acceptance

Both branch and PR CI passed Python tests/coverage, web build/client checks, dependency audit and full-history secrets scanning. All three CodeQL analyses and the aggregate gate passed. Alert #149 was individually reviewed as the byte-identical moved workspace guard previously reviewed in #101: canonical containment is checked before the path is returned. It was marked false positive with that reasoning; no scan rule was disabled.

Post-merge housekeeping removes accidentally tracked `.coverage` and `coverage.xml` outputs and adds explicit ignore rules. The committed acceptance summaries remain the validation record; generated reports remain available locally.
