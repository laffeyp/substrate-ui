# Targeted package finding recheck

Read-only recheck of the staged pair after the installer correction and supervisor documentation/CI edits. No builds, installs, tests, apps, or desktop interactions launched by this reviewer. This supersedes the implementation-finding status in PACKAGE-REVIEW.md; that report remains the initial audit snapshot.

| Initial finding | Current disposition |
|---|---|
| Refresh provenance | Resolved in source. `scripts/install-local-substrate.sh` now writes `.venv/substrate-install.json` and an identical compatibility record for the existing updater. Records source Git revision, selected current package/build inputs, installed package, metadata, and complete RECORD-listed distribution content hashes. Revision is unavailable rather than borrowed from an enclosing Git repository. Existing noneditable, selected-source, own-site-packages and stale-package refusal checks remain. |
| CI refresh/locking | Resolved. `.github/workflows/ci.yml:82,145` explicitly reinstall substrate-kernel from the locked UI environment; coverage run/report/XML at 89/93/96 use `uv run --locked`. |
| Working-agreement interpreter/resources | Corrected portions verified: wizard row 245, view predicate row 291, trigger-input predicate row 294, checker discovery row 295, shared-store launcher row 412, coverage dependency row 426 and observation command row 470 now match implementation. See residual canonical rows below. |
| Script help/output | Resolved. No `--project ../substrate` remains in active scripts/*.py; all eight affected scripts now describe UI commands. Immutable fixtures were not included in this correction requirement. |
| Migration old owner | Resolved. Library migration table now names kernel/envelope.py, matching baseline. |

Installer's `INSTALL-CORRECTION-REPORT.md` records the focused subprocess fixture and existing installed topology/session proof: final `2 passed in 1.71s`, Bash syntax check, Ruff and diff checks. Reviewed source confirms the fixture independently calculates hashes, exercises metadata-only change and own/ancestor Git distinction, and retains stale-package refusal. These are builder receipts, not tests rerun by this reviewer. The compatibility stamp means sync-kernel's current reader continues to receive the same selected-source/package fields plus the new provenance; no updater break is introduced. A real local refresh remains supervisor-owned.

## Residual canonical registry mismatch at recheck

At the inspected snapshot, `WORKING_AGREEMENT.md:293` still assigns producer construction and termination/refusal detail to definition.py, while actual `definition.py:20,47,95,102-103` delegates to `producers.py` and `termination.py`. The registry needs explicit owners for `SessionProducers`/`session_producers`, the predicates, `session_termination`/`refuse_all_completed`, and external admission/Runtime factory, consistent with the new conceptual files.

At line 336 it still says threads.py, run_table.py and one_shot_runs.py all pass budget_us directly. Only run_table.py:143 and one_shot_runs.py:333 do so; threads.py:111 calls `bus.create_runtime`. Correct the row to distinguish these existing callers.

A scan of canonical-home columns for topologies/ and launch/ found no missing concrete paths. The only repeated home is service.py at rows 317/318, correctly describing different ProgramOwners and Sessions types. There is no second stale wizard or interpreter row. These residuals were sent to the supervisor for the current documentation correction, not treated as a runtime implementation failure.

## R3-071 evidence applicability

Existing evidence is affirmative acceptance evidence, not discarded because this audit did not rerun it:

- `paired-commits.json` identifies library `89e2ee7f3a3cdfb30cf7bb791a57d3e240716af6` and UI `32f2be15ba63e5a9f891a9cf1932b59e880be277` in the staged pair.
- `final-public-install-proof.json/.log`: exit 0, 3 passed. The test builds an offline wheel, installs it into a fresh temporary venv, probes with isolated Python outside both checkouts, checks site-packages/resource origins and absence of UI, runs an installed example and level-2 replay. The companion public API test runs in the same receipt.
- `final-session-install-proof.json/.log`: exit 0, 69 passed over installed-boundary, updater and manifest tests. The installed-boundary probe uses `-I -S -B`, a temporary cwd, explicit UI/site-packages entries, noneditable provenance, public topology and headless session/language assertions, and rejects library checkout entries in sys.path. These are applicable tests of the required installed boundary.
- `final-build.json`, `final-runtime-package.json`, and `signed-candidate.json`: build/runtime/signed Electron candidate exit 0. Signing command explicitly forces signing and disables notarization only.
- `candidate-verified.json`, `candidate-verify.log`, and inspected `candidate_audit.py`: real candidate signature, exact recorded source/wheel provenance, bundled import origin and locked dependency closure were checked by the actual updater verification functions. Candidate UI revision equals the recorded pair; kernel content hash is `6e053af31042ec440531c3d849f7870b2f57b7123f2d9e1ab047c9226461d2dd` and wheel hash is `3d89ead7594e4d1c1d1702746bc00481fafb0390abda71c39582a1dc84664513`.
- `packaged-smoke.json/.log`: exit 0, actual packaged qwen2.5:7b-instruct-q4_K_M turn reached transcript, parked, populated the Structure graph, and teardown left zero backends. It used hidden mode and an isolated `/tmp/sr3-x7ugy829/smoke-home/state` state path. It is not evidence of a live installed-app replacement, and the paired receipt explicitly claims none.

A direct Git comparison with those paired commits finds current library changes confined to migration documentation and module docstrings; UI changes are the audited documentation/help/CI/install-provenance correction and its fixture. Therefore those receipts remain applicable behavioral evidence for the unchanged application mechanisms. They do not identify current source bytes as the exact bytes sealed in that prior candidate. The provenance correction has its separate focused receipt; current refresh/provenance must be recorded separately when performed. No unrun broad gate is asserted to be an implementation defect, and no unnecessary broad rerun is prescribed by this review.

## Final targeted closure

Re-read staged UI commit `ffd7d116` and library commit `4c71d490`. The remaining working-agreement findings are closed: rows 292-295 now explicitly own Producer assembly, Predicates, termination selection/refusal, and external events/Runtime creation; row 297 delegates assembly and termination to those owners; row 340 distinguishes the worker's create_runtime call from the two direct Runtime callers. The overlapping Views and trigger-input rows point to predicates.py and do not claim ownership of its functions. Shared-store row 416 correctly requires the installed noneditable package. Migration row 25 continues to name kernel/envelope.py. No actionable documentation residual remains from this package review.

This final pass inspected source only and launched no additional tests. The supervisor reports canonical real-refresh provenance verified and final focused public/installed checks passed; those receipts belong to the supervisor's final acceptance record. A current signed candidate is being rebuilt, so the prior R3-071 candidate remains identified only by its recorded prior pair rather than relabeled as current bytes.
