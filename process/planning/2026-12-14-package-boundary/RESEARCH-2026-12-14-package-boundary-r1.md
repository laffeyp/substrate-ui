# Substrate as an artifact dependency — research, edition 1

2026-12-14. Status: research complete for the initial proposal; implementation not started. Companion: [implementation plan](PLAN-2026-12-14-package-boundary-r1.md). This is a new project after the [completed refactor](../2026-12-13-substrate-and-substrate-ui-refactor/README.md), not a reopening of its architecture.

## The intended boundary

Substrate is the independently useful computational orchestration library. Substrate UI is a consumer, potentially private. A wheel is the handoff between them. Development builds consume a locally built wheel; release builds consume an exact published wheel. The import name remains `substrate`, and the existing distribution name remains `substrate-kernel`. No new runtime package split is proposed.

The UI release sequence can coordinate publication of a required library version, but the Substrate repository owns building, testing and publishing that distribution. An unchanged library does not need another release for every UI release. The UI's own source, session topology, language features and signing credentials do not enter the public library artifact.

## What exists now

Inspection baseline: Substrate `5b136c78`, UI `35efde7b` on local main. Paths below are relative to the named repository.

| Surface | Actual current behavior | Consequence |
|---|---|---|
| Substrate `pyproject.toml` | Hatchling, `src/substrate`, distribution `substrate-kernel`, version `2.0.0`; wheel and sdist targets declared | The library already has a real distribution boundary |
| UI `pyproject.toml:37` and `uv.lock` | Unversioned dependency plus `{path = "../substrate", editable = false}` | Installed code is non-editable, but dependency resolution still needs the source checkout |
| UI `scripts/fetch-python-runtime.sh:55–127` | Builds a wheel from sibling HEAD or dirty source, installs it alongside exported UI dependency pins | The app contains a wheel installation, but UI packaging owns upstream source building |
| UI runtime dependency export | Uses `--frozen`, removes the library entry, exports without hashes, installs the separately built wheel with `--no-deps` | Must prove the wheel's metadata matches the resolved dependency closure; the library wheel and transitive pins are not one locked artifact selection today |
| UI `scripts/release.sh` | Requires sibling source, invokes several Python checks in the library environment, then builds its wheel locally | A source-coupled release path; some commands still precede the refactor's UI-owned environment |
| UI `scripts/sync-kernel.sh` | Checks sibling Git/source and expects local-wheel installation metadata | Its good identity checks must become artifact checks supporting either local or registry provenance |
| UI `.github/workflows/ci.yml` | Chooses a matching sibling branch, else default, and checks out Substrate in both Python/web jobs | The consumer cannot currently validate from its checkout plus packages alone |
| UI `.pre-commit-config.yaml` and `.githooks/pre-commit` | Invoke shared check scripts from sibling source | Development tooling also crosses the boundary, independently of runtime imports |
| UI harness and documentation | Some live subprocess argv and old runbook examples still contain `../substrate` | Fix actual callers and current docs; retain historical snapshots as history |
| Substrate `.github/workflows/` | CI exists; no publishing workflow found | Automated PyPI publishing must be established, not assumed |

A non-editable directory dependency is already built and installed as a package. The missing property is independence from the directory at resolution, build and tool execution time. uv documents the distinction between directory installs and editable installs, and supports a wheel file as a development source. [uv dependency sources](https://docs.astral.sh/uv/concepts/projects/dependencies/)

## Published state and version identity

The PyPI JSON API was read on 2026-12-14. Its latest version is `1.1.2`, uploaded 2026-11-09. The wheel SHA-256 is `6ef18c07249a94ead2b778b1c7b2ed63b8f5ec80ae9e7e9ed682c1846b301af0`. The refactored source declares `2.0.0`; no `2.0.0` release was listed. Therefore removing the local source override is not enough: the new API needs its first compatible public distribution. Recheck availability immediately before release. [PyPI package metadata](https://pypi.org/pypi/substrate-kernel/json)

Use distinct development identities, such as an upcoming version with `.devN` and a local `+g<commit>`/content suffix. A dirty build needs a content identity, not just HEAD. The exact counter/version mechanism remains an implementation proof item. Public release artifacts have a public PEP 440 version, without a local suffix; PyPI forbids local-version identifiers. A dependency constraint like `==2.0.0` alone is not a release-origin guard because local labels can match a public equality constraint. Release validation must also inspect the selected version and registry origin. [Version specification](https://packaging.python.org/en/latest/specifications/version-specifiers/)

Development artifacts and publishable candidates are different stages. Do not rename a development wheel into a release: its metadata, filename and hashes would disagree. Once a clean candidate is built with the intended public version, test and publish those same bytes. A failed published release gets a new version; it is not overwritten.

## Proposed development workflow

1. Explicitly build Substrate from a chosen checkout. Only this producer step reads source. Output: wheel, package version, SHA-256, source revision and dirty/content identity.
2. Give the UI the wheel path or a CI artifact reference. It need not know where the source checkout lives.
3. Resolve the UI dependency set against the wheel's actual metadata, including `openai-compat`. Use a generated development project/lock derived from the committed UI dependency declarations, with a wheel-file source replacing only the library selection. Never maintain a second dependency list by hand.
4. Install into an isolated development environment and consistently launch checks, harnesses and daemon with that environment. The normal published lock stays untouched.
5. A changed library is observed only after a new wheel is built and selected. No editable install, source-path injection or source-tree fallback.

This generated project is a small input adapter around uv, not a custom resolver or package registry. Its exact routing through npm, hooks and daemon launch needs a bounded proof before implementation cards are finalized. An ad hoc `pip install` over an environment later managed by ordinary `uv run` is insufficient: uv can synchronize it back to the project lock. [uv locking and syncing](https://docs.astral.sh/uv/concepts/projects/sync/)

A local wheelhouse (`--find-links`) is also standard. Prefer an explicit selected wheel initially: it is easy to identify, transfer and hash. Introduce a private index only if several developers/CI systems actually need hosted package discovery; it is not necessary for this boundary. [uv package indexes](https://docs.astral.sh/uv/concepts/indexes/)

## Proposed release sequence

A release selects an exact Substrate version and candidate digest. If that version is already published and matches the selected artifact, reuse it. Otherwise the Substrate-owned workflow builds/tests the clean public-version sdist and wheel, then publishes the tested distributions. The UI coordinator waits for those artifacts to be available from PyPI and verifies their identity, rather than assuming an upload response means every installer can already fetch them.

Next update the UI's exact dependency pin and registry-backed lock as a reviewed release-preparation change. In a clean UI-only checkout, install the locked dependencies, build the bundled runtime and signed app, exercise that app, then notarize/distribute the tested app. The shipped app still bundles Python and its dependencies; end users do not fetch PyPI packages at application startup.

`uv build --no-sources` removes uv-specific build dependency overrides; the default build produces an sdist and builds the wheel from it. Both archives still need clean-environment checks for omitted resources and metadata. [uv building and publishing](https://docs.astral.sh/uv/guides/package/)

Use PyPI Trusted Publishing from a workflow owned by the Substrate repository, with job-scoped `id-token: write` and a named publishing environment. Keep build/test jobs separate from the upload job. This avoids a persistent PyPI token in the UI repository. Account ownership and existing publisher configuration have not been inspected; those are setup facts to establish before publication. Cross-repository dispatch identity is also a setup choice, not an assumed credential. [PyPI Trusted Publishing](https://docs.pypi.org/trusted-publishers/using-a-publisher/)

There is no atomic transaction spanning PyPI and the UI release. If UI packaging fails after the library is published, leave that library version available, fix the UI and retry against the same pinned bytes. Publishing the library does not authorize distributing an untested UI build.

## Provenance and constraints to retain

Keep the existing package identity, installed metadata, resource, Python-version, dependency, signing and hidden-renderer checks. Generalize provenance to version + wheel hash + origin + source revision/receipt. A registry install need not have the local file `direct_url.json` shape that the current updater requires. Lack of a local-file receipt must not itself reject a valid registry install. [Direct URL installation metadata](https://packaging.python.org/en/latest/specifications/direct-url/)

The UI release lock must contain registry artifacts, exact versions and hashes; no local/Git/directory sources. Export hashes for bundled installs and verify dependencies rather than resolving a second unconstrained set. Source/runtime Python compatibility and native wheel availability must be checked for each supported target. Preserve the public API import contract too: package installation prevents source coupling, but does not by itself make every import a supported API.

Shared quality gates need their own home. For this first change, put the two required checks under UI-owned development tooling with equivalent rule tests; do not add development lint machinery to the public runtime package merely to avoid a small independent tool boundary. A separately versioned tooling distribution can be considered later if shared maintenance warrants it.

## Executed proof and limits

Using installed uv `0.11.8`, ran `uv build --no-sources --out-dir /tmp/substrate-boundary-research-dist substrate`: sdist and wheel built successfully. An isolated temporary consumer declared a wheel-file source, ran `uv sync`, then `uv run --locked python -I`. It imported `Bus`, `Topology` and `Runtime` from its own `site-packages` and reported version `2.0.0`. No Substrate source directory was placed on the consumer import path. The source checkout remained elsewhere on disk; this was not a filesystem-denial test. The committed [probe receipt](evidence/wheel-install-probe.json) records the commands, version, digest and installed import path; full local evidence remains in `runs/package-boundary/probe.json`.

The probe used a fresh resolution, not the UI lock, and did not exercise UI behavior, dirty build numbering, publication, cross-repository automation, release signing or registry provenance. Those remain explicit implementation gates. No active environment, runtime source, installed app, account setting or published package was changed by this research.
