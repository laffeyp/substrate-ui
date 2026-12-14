# CI library offline wheel cache report

Status: PASS locally; GitHub matrix pending supervisor push. No commits made.

## Bounded change

Only library `.github/workflows/ci.yml` changed. The existing matrix venv creation remains. Installation exports the locked dev extra for the matrix interpreter, then pip-installs those pins into that venv. This warms both exact locked wheels and resolver index metadata. Test setup preserves `UV_CACHE_DIR` and `UV_PYTHON_INSTALL_DIR`, falling back to `uv cache dir` and `uv python dir` before changing HOME. Test invocation explicitly retains locked dev dependencies and matrix Python. Tests, thresholds, and offline assertions are unchanged.

## Proof

Host: macOS arm64; uv 0.11.8; CPython 3.12.13. Fresh directory `/tmp/substrate-ci-library-proof.adENCJ` contained an initially absent cache and separate environment. Shared UI/library `.venv` paths were not used or changed. Cache was populated only by these workflow-equivalent install commands (temporary venv replaces CI `.venv`):

```sh
export UV_CACHE_DIR=/tmp/substrate-ci-library-proof.adENCJ/cache
export UV_PROJECT_ENVIRONMENT=/tmp/substrate-ci-library-proof.adENCJ/environment
export UV_PYTHON_INSTALL_DIR=/Users/peterlaffey/.local/share/uv/python
PROOF_PYTHON=/Users/peterlaffey/.local/share/uv/python/cpython-3.12-macos-aarch64-none/bin/python3.12
uv venv --python "$PROOF_PYTHON" "$UV_PROJECT_ENVIRONMENT"
uv export --locked --extra dev --no-hashes --python "$PROOF_PYTHON" --output-file /tmp/substrate-ci-library-proof.adENCJ/requirements.txt
uv pip install --python "$UV_PROJECT_ENVIRONMENT/bin/python" -r /tmp/substrate-ci-library-proof.adENCJ/requirements.txt
HOME=/tmp/substrate-ci-library-proof.adENCJ/home.jFfXcM UV_OFFLINE=1 uv run --locked --extra dev --python "$PROOF_PYTHON" pytest tests/test_installed_public_examples.py -vv
```

All commands exited 0. Final test output: `1 passed in 2.01s`. `find /tmp/substrate-ci-library-proof.adENCJ/home.jFfXcM -mindepth 1` returned no paths. `git diff --check` exited 0.

Logs: `/tmp/substrate-ci-library-proof.adENCJ/install.log`, `test.log`, and `result.log`.

## Signal trace and observation

No runtime tags authored. The existing test built a wheel offline, exported locked constraints offline, created a clean venv, and installed the wheel offline from the populated cache. Its isolated interpreter verified packaged public example modules/resources/tokenizer, all ten public CI topology factories, installed record start/finalisation boundaries, and absence of UI/private packages. The installed CLI ran a fresh strict debate topology and successfully verified Level 2 replay for both that fresh record and the packaged debate record. These assertions passed through the unchanged test; subprocess output is captured internally by that test.

## Rubber Duck pass

Sequence: offline wheel build completed; locked constraints exported; fresh environment accepted wheel/dependencies; installed-only import/resource assertions passed; strict topology run completed; fresh and packaged records passed Level 2 replay; empty HOME remained empty.

Resolved-here observation: an initial fresh-cache experiment using `uv sync --locked --extra dev` populated wheels but not the index metadata needed by subsequent offline `uv pip install`. It failed on click resolution while HOME remained empty. Evidence remains at `/tmp/substrate-ci-library-proof.ngfE72/test.log`. Replaced sync with locked export plus pip install and restarted proof with a new cache; passed. No missing pairs, ordering violations, vocabulary changes, payload anomalies, timing surprises, or tone findings remain. Matrix-specific Ubuntu/macOS Python 3.12–3.14 validation remains with GitHub CI; local proof covers macOS Python 3.12 only.
