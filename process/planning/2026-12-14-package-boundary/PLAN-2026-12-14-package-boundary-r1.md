# Package boundary — implementation plan, edition 1

2026-12-14. Status: proposed, not executing. Basis: [research edition 1](RESEARCH-2026-12-14-package-boundary-r1.md). The prior [refactor is complete](../2026-12-13-substrate-and-substrate-ui-refactor/README.md). This plan changes dependency acquisition, development tooling and releases; it does not redesign the topology/runtime/session architecture.

## Outcome

Substrate UI develops, tests and ships as a consumer of `substrate-kernel` artifacts. Source checkout access is confined to an explicit upstream package-build step. A normal UI checkout can install/test/build without a sibling Substrate repository. A private UI repository has the same dependency contract as any external consumer.

Development: source → local wheel → isolated UI environment → dev app/tests.

Release: clean Substrate candidate → library tests → PyPI publication → exact UI registry lock → bundled app → app checks/signing/notarization → UI distribution.

The UI release operation coordinates these stages when necessary. Substrate owns publishing; existing compatible releases can be reused. Nothing is uploaded as part of implementing the local development workflow.

## Architecture by artifact type

| Kind | Named architecture | Responsibility |
|---|---|---|
| Python library source and `pyproject.toml` | Independently versioned library distribution | Define package API, metadata, resources and compatibility |
| Wheel/sdist | Immutable build artifacts | Carry distributable code and dependencies; identified by version and digest |
| UI `pyproject.toml` and lock | Locked application dependency graph | Select a published library version and complete dependency closure |
| Development project/lock | Generated environment configuration | Select a local wheel without editing the committed release lock |
| Packaging commands | Thin command orchestration | Build or consume artifacts through uv; never duplicate dependency resolution |
| GitHub Actions | Staged build/test/publish pipeline | Transfer verified artifacts and isolate upload permissions |
| Bundled Python and Electron app | Deployment artifact | Ship the selected dependency closure; retain signing and runtime proofs |
| Provenance JSON | Artifact receipt | Bind source identity, package version/hash, lock and app build |

## Proposed file homes

These are proposed exact owner paths, not files already authored. Existing entry points remain wrappers until their callers and tests are migrated; do not create competing package-build implementations.

| Repository/path | Planned responsibility |
|---|---|
| Substrate `pyproject.toml` | Release metadata and selected version scheme; preserve package/resource membership |
| Substrate `scripts/packaging/build.py` | Explicit source-to-wheel/sdist command and artifact receipt; development version handling is settled in P1 |
| Substrate `.github/workflows/ci.yml` | Test installed distribution in a source-free consumer job |
| Substrate `.github/workflows/publish.yml` | Build/test/transfer/publish the selected public-version artifacts using Trusted Publishing |
| Substrate `tests/packaging/test_artifact_contract.py` | Artifact metadata, resources and isolated-install contract |
| UI `pyproject.toml`, `uv.lock` | Published dependency selection; retire sibling-directory source mapping |
| UI `scripts/packaging/environment.py` | Generate the development wheel selection/lock and run commands in the selected environment |
| UI `scripts/packaging/provenance.py` | Shared local-wheel/registry artifact identity validation |
| UI `scripts/packaging/runtime.py` | Consume the selected locked artifacts into bundled Python; never build sibling source |
| UI `scripts/packaging/release.py` | Coordinate required publication, registry verification and existing UI release gates |
| UI `scripts/fetch-python-runtime.sh`, `scripts/release.sh`, `scripts/sync-kernel.sh` | Existing interfaces delegate to their new owners; updater retains safe replacement behavior |
| UI `scripts/quality/strip_comments.py`, `scripts/quality/check_status_literals.sh` | UI-owned equivalents of the currently borrowed development checks |
| UI `.githooks/pre-commit`, `.pre-commit-config.yaml`, `package.json` | Route existing checks/build commands through selected UI environment/tool homes |
| UI `electron/main/daemon_process.ts` | Use the selected development interpreter without silently restoring another dependency selection |
| UI `electron-builder.config.js` | Read generalized package provenance, preserving signed-bundle identity |
| UI `.github/workflows/ci.yml` | Default published-package consumer job; explicit candidate-wheel consumer path |
| UI `tests/test_installed_substrate_boundary.py`, `tests/test_runtime_packaging.py`, `tests/test_sync_kernel.py` | Extend existing observation/identity tests rather than replacing their checks |
| UI `tests/packaging/` | Tests for environment selection, wrong artifacts and release refusal |
| UI `README.md`, current build runbook, `WORKING_AGREEMENT.md` | Installation/release commands and canonical tooling homes |

Generated inputs belong under ignored `build/package-environment/`; artifacts and receipts under `build/packages/`. They are not a second source tree. No hand-maintained dependency duplication. P1 must establish exact command routing and dirty-version mechanics before any implementation card treats these proposed paths as frozen.

## Epics and ordered gates

| Epic | Bounded work | Completion evidence |
|---|---|---|
| P1 — prove the artifact handoff | Build dev wheel from clean and dirty inputs; derive a UI development project/lock; exercise extras and a transitive dependency change; prove every launch uses that selection | Wheel hash and imported version/path agree; no editable/local-directory imports; ordinary command execution cannot silently swap back to published code; committed lock unchanged |
| P2 — library producer | Implement the single build owner and receipt; test wheel and sdist in clean environments; settle public/development version identity | Resources and CLI work from installed artifacts; source checkout absent from consumer job; dirty artifact unmistakably non-releasable |
| P3 — independent UI development | Consume wheel, route daemon/tests/hooks/harnesses consistently, replace borrowed quality scripts and stale sibling argv | UI-only checkout plus wheel passes required checks and hidden app smoke; source edit alone has no effect, rebuild/select does |
| P4 — artifact-only app packaging | Runtime assembler consumes the selected wheel/lock; generalize updater/build provenance | Built app imports selected package; dependency check and hashes pass; wrong hash/version/resource is refused; current signed hidden smoke passes |
| P5 — public publishing | Configure Substrate-owned workflow and publisher identity; test build→test→upload artifact transfer and retry behavior | Candidate bytes tested before upload; credentials limited to publish job; final version and artifact identity checked; no public upload until deliberately invoked |
| P6 — registry-backed UI release | Publish first compatible version if absent, then update UI pin/lock; remove source override and same-name sibling branch fallback; run UI-only release build | Fresh registry-only environment builds/tests without sibling source; local suffix/path/Git override or wrong hash makes release fail |
| P7 — close and document | Correctness review against observed flows, retain receipts, finish runbook/registry updates | One supported dev flow and one supported release flow; no hidden source dependency; user-facing invocation stays simple |

P1–P4 can operate before any PyPI publication. Do not remove the last functioning default dependency path until the replacement has passed. P6's committed registry pin cannot be finalized against a version that PyPI does not yet serve. Stage and review that change before publication, then regenerate/verify the actual registry-backed lock after publication; never pretend a local-wheel lock is a release lock.

Each epic becomes small, self-contained SDD cards after P1 resolves its mechanics and the final file/command map is reviewed. Builders receive the original kit AGENTS.md and their card, not this planning corpus. No builder should improvise ownership, source selection or version policy during execution.

## Required acceptance cases

1. Published-package UI CI has no Substrate checkout. Dev candidate CI receives a wheel/receipt, not source. Any upstream source build occurs in a separate producer job.
2. Installed metadata and imports point to the selected environment/package; no editable marker, `.pth` source link, `PYTHONPATH` injection or opportunistic sibling fallback.
3. Changing a library file cannot alter an already-installed UI environment. Selecting a newly built wheel does, with a different artifact identity.
4. A wheel with changed dependencies/extras is re-resolved and locked correctly. Installing it over an obsolete closure with `--no-deps` cannot yield a false success.
5. Repeated normal launches/checks preserve the selected development wheel. Missing/stale generated input fails clearly rather than silently changing modes.
6. Release refuses dirty/local-version artifacts, local/Git source selections, version/digest mismatch and incomplete dependency/resource sets.
7. After publication, registry download digest matches the tested candidate. UI packaging uses that artifact, not a fresh source rebuild with the same version string.
8. Retry after failed upload or failed UI packaging is explicit: reuse matching published bytes; stop on a conflicting version; never overwrite or silently choose a different release.
9. Existing session/model/editor behavior, hidden rendering, package signatures and safe updater replacement remain tested. No automatic installation replaces the user's running app during this project.
10. UI application release and library release can advance independently. A second UI release with unchanged dependency reuses the published package; the public Substrate build never imports or ships private UI source.

## Remaining decisions before execution cards

- P1 proves a minimal development-version/counter mechanism and generated-project routing, including `npm run electron`, hooks and harness subprocesses. The isolated research probe establishes basic wheel installation only.
- Confirm PyPI project administration and Trusted Publisher configuration. Select the authorized cross-repository dispatcher (operator `gh` command or narrowly scoped CI identity). No access or credential availability is assumed.
- Confirm the first compatible public release number after checking API compatibility and existing registry versions; `2.0.0` is current source metadata, not authorization to publish it now.
- Freeze the complete live caller inventory and final file map after that bounded prototype; historical docs/fixtures are not executable callers.

No runtime source or release configuration is changed by this planning edition. Review correctness of dependency selection, artifact identity and failure recovery before implementation. Preserve this full edition when a new one is written; update the folder index to the complete replacement, not to a patch list.
