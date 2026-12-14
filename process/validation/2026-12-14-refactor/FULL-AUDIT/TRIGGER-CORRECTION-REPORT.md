# Trigger/context grouping correction report

Executed 2026-12-14 against the actual staging source at
`worktrees/modular-refactor/refactor-staging/substrate`, using its `.venv/bin/python`.

## Changes

- Moved `src/substrate/trigger.py` to `src/substrate/trigger/definition.py` and
  `src/substrate/context.py` to `src/substrate/trigger/context.py`; adjusted relative imports.
- Added `trigger/__init__.py` with explicit public exports, TYPE_CHECKING reexports,
  lazy resolution and caching, and AttributeError for unknown names. The exports are
  Trigger, Ctx, Predicate, Once, PerEvent, PerKey, WhileTrue, Logical, WallClock,
  Cooldown, and FiringPolicy.
- Updated context imports in root __init__, predicate/definition, topology/definition,
  topology/join, topologies/best_of_n/__init__, topologies/tool_loop/topology,
  examples/adversarial_pair, and examples/conversation/engine. Example files are under
  `src/substrate/examples`, rather than a root examples directory.
- Extended `tests/kernel/test_typed_topology.py` with eight fresh-process import-order
  cases. Each of four initial modules is exercised with normal root initialization and
  with an isolated package namespace to expose cycles otherwise masked by root imports.
  Checks cover canonical source paths, all public export identities, cached attributes,
  unknown attributes, root API identities, and runtime evaluation of Predicate.__value__.
- No context shim remains. Existing substrate.trigger imports remain supported.
  No primitive, runtime machinery, fixture, or event identity was changed by this worker.

## Verification

All commands ran in the staging substrate directory. Source probes explicitly selected
its `src` directory; subprocess probes use isolated Python startup and insert that source
directory explicitly.

| Check | Exit | Output |
| --- | --- | --- |
| `PYTHONPATH=src .venv/bin/python -m pytest tests/kernel/test_typed_topology.py tests/topology/test_builder_equivalence.py tests/kernel/test_runtime.py tests/kernel/test_runtime_liveness.py -q` | 0 | 28 passed in 1.12s |
| `.venv/bin/python -m ruff check` over the 12 scoped Python files | 0 | All checks passed! |
| `.venv/bin/python -m ruff format` over the same files | 0 | 1 file reformatted, 11 files left unchanged |
| `.venv/bin/python -m ruff format --check` over the same files | 0 | 12 files already formatted |
| Staging-source AST preservation probe | 0 | All 10 baseline source files preserved except import spelling; no root context shim or trigger module remains |

The AST probe compared snapshots taken immediately before this worker's edits with the
resulting source. It normalized only ImportFrom module and level fields; import names,
aliases, annotations, declarations, and executable statements remained identical. It
covered the two relocated implementations and all eight import-only callers. The new
facade and added tests are intentionally new AST. Root __all__ is unchanged under this
comparison.

## Signals and Rubber Duck observations

No new signal vocabulary or runtime emission was introduced. The existing declaration
test ran the same topology twice, verifying exactly one Verdict and one existing
`substrate.TriggerFired` event for `adjudicate-on-candidate` in each run. The route/slot
runtime case verified finalised status and Ping/Pong output. Existing runtime and builder
tests also passed. These are test assertions over runtime records, not a separate capture
or vocabulary audit.

Sequence observation: each declaration run contains one trigger-fired event for the
adjudicator and one Verdict. The test asserts counts, not their temporal ordering; no
stronger ordering claim is made here. No missing pair, payload anomaly, timing surprise,
tone change, or vocabulary gap surfaced from the bounded checks. The potential import
cycle was resolved here by the lazy facade and verified through isolated fresh-process
imports and Predicate alias evaluation.

No scope gap remains in the worker assignment. Supervisor retains graph-contract and
documentation updates and overall sprint grading. No commit or application launch was
performed.

## Commit-gate correction

The supervisor reported that the commit gate rejected `importlib.import_module` in the
new facade: library string loads are permitted only in CLI code. The initial focused
tests and Ruff checks did not detect this repository-specific restriction.

Replaced string-based module loading with ordinary local imports in the Predicate,
Ctx, and definition branches of __getattr__. Lazy resolution, caching, explicit exports,
unknown-attribute rejection, and runtime alias evaluation remain intact. No gate
exemption was added.

Revalidation against the staging source: the same focused pytest command exited 0
with **28 passed in 1.13s**; scoped Ruff check exited 0 with **All checks passed!**;
scoped Ruff format --check exited 0 with **12 files already formatted**. Supervisor
retains restaging and commit-gate execution; this worker made no commit.
