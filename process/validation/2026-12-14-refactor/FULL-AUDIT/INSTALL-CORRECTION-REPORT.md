# AUDIT-INSTALL correction report

Result: PASS for the bounded builder contract. Real local refresh remains supervisor-owned and was not run.

## Changed files

Within `refactor-staging/substrate-ui`:

- `scripts/install-local-substrate.sh`
- `tests/test_installed_substrate_boundary.py`

This report is the only additional authored file. No commits, app launches, library edits, or dependency changes.

## Implementation and preservation

The canonical successful record is now ignored `.venv/substrate-install.json`; `.venv/substrate-kernel-refresh.json` receives identical content for compatibility. Both writes occur only after verification. Existing shell interface, noneditable local pin verification, selected source URL check, own-venv interpreter/site-packages checks, and exact source/installed package byte comparison remain intact.

The stamp records Git HEAD (explicit `unavailable` when Git cannot resolve it), selected source input names and a length-framed SHA-256 digest of current bytes, including dirty inputs. Current wheel inputs comprise `src/substrate`, `pyproject.toml`, configured README, LICENSE, and configured/default license files. The inspected wheel configuration selects only `src/substrate`; sdist-only tests and documents, caches, and history are excluded. README and legacy license file declarations are read from project metadata.

Installed metadata is read from verified own site-packages, including actual METADATA, WHEEL, direct_url.json and RECORD. The stamp includes metadata file names/hash, package hash, and distribution file names/content hash. The latter also reads all RECORD-listed files, including console scripts permitted within the own venv. Missing required metadata or recorded files prevents stamping.

The fixture now supplies complete RECORD rows with SHA-256 hashes and lengths plus RECORD's own blank hash/size row. Assertions independently calculate expected source/build, package, metadata, and distribution digests. A non-Git fixture proves explicit unavailable revision; a committed Git fixture proves exact HEAD while dirty README and installed METADATA changes alter provenance without package changes. The original stale-package refusal remains tested and both successful stamps remain byte-identical after refusal.

## Checks

- `.venv/bin/python -m pytest tests/test_installed_substrate_boundary.py -q`: exit 0; final output `2 passed in 1.02s`. Includes the existing installed public topology/headless session check and the expanded refresh fixture.
- `bash -n scripts/install-local-substrate.sh`: exit 0; no output.
- `git diff --check`: exit 0; no output.
- `shellcheck`: unavailable (`command -v shellcheck` did not locate it); not run.

## Signal contract and Rubber Duck Pass

No new product signals were introduced or claimed. This correction changes install provenance only; existing runtime checks remain intact.

Sequence: fresh fixture verification writes both matching successful stamps; metadata-only refresh records unchanged package digests and changed source-input/metadata/distribution digests plus actual Git HEAD; changed source package is refused and neither stamp changes. These observations are established by subprocess results and byte/hash assertions.

Missing pair: none. Order violation: none; verification precedes successful stamping. Vocabulary gap: none for this tooling-only correction. Payload anomaly: original missing revision/build/metadata evidence and noncanonical stamp path resolved here. Timing surprise: none. Tone trace: no product-facing text changed.

Limitation: the input selection follows the actual inspected local wheel configuration, not a generic interpreter for future arbitrary build backends/hooks. Changes to that build configuration require revisiting input selection. No real refresh outcome is claimed by this builder report.

## Supervisor review corrections

Removed the new inline comments from the script Python body and test to follow the working agreement's comment restriction. Formatted the test with Ruff. Revision lookup now requires `git rev-parse --show-toplevel` to resolve exactly to the selected source root before recording HEAD. The fixture additionally creates a committed ancestor repository around the exported source, confirms revision remains `unavailable`, then creates the source's own repository and confirms its actual HEAD.

Distribution hash scope includes all actual RECORD-listed files, including generated `.pyc` files if listed, plus the complete package and actual dist-info files. Package and source-input hashes deliberately omit bytecode/cache files. Consequently the distribution hash identifies the installed instance and may change when recorded bytecode changes; it is not a reproducible source-only build digest.

Read-only inspection of the staging venv's actual `importlib.metadata.distribution("substrate-kernel").files` returned 224 RECORD files and zero `.pyc` rows at this check (exit 0).

Final checks after corrections:

- `.venv/bin/ruff format tests/test_installed_substrate_boundary.py`: exit 0; `1 file reformatted`.
- `.venv/bin/ruff check tests/test_installed_substrate_boundary.py`: exit 0; `All checks passed!`.
- `.venv/bin/ruff format --check tests/test_installed_substrate_boundary.py`: exit 0; `1 file already formatted`.
- `.venv/bin/python -m pytest tests/test_installed_substrate_boundary.py -q`: exit 0; `2 passed in 1.71s`.
- `bash -n scripts/install-local-substrate.sh`: exit 0; no output.
- `git diff --check`: exit 0; no output.
- Shellcheck remains unavailable. Real refresh remains unperformed by the builder.
