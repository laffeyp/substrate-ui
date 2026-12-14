# CI library offline wheel cache
Status active. Read original /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/sdd-kit-3/AGENTS.md then this card only; builder context override means no history/blackboard/WA.
Work in /Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/refactor-staging/substrate. Supervisor owns commits/pushes; do not commit.
## Scope
Modify only .github/workflows/ci.yml to correct cache and deterministic dependency setup. CI PR1 Ubuntu3.12 job152103384132 log /tmp/substrate-pr-ubuntu312.log proves setup-uv uses /home/runner/work/_temp/setup-uv-cache; test step overwrites UV_CACHE_DIR with empty REAL_HOME/.cache/uv. test_installed_public_examples uses offline uv build and locked export/fresh wheel install; cannot find hatchling in wrong cache.
Read workflow, pyproject/uv.lock, tests/test_installed_public_examples.py. Preserve setup-uv provided cache and Python-install environment paths with appropriate fallback; install locked dev extra with matrix Python so offline installed-wheel test can find exact locked wheels. Do not change tests/assertions, skip anything, lower thresholds, or enable test network.
## Artifact/observation contract
Reproduce offline wheel gate under empty HOME using a fresh isolated cache populated only by proposed workflow install, matrix-interpreter equivalent. Do not modify shared UI/lib active .venv during proof: use UV_PROJECT_ENVIRONMENT separate tmp path and explicit Python. Ensure empty test HOME remains empty. Existing wheel test invokes repository source but environment probe must use populated cache; exact command captured. Return proof/log and bounded diff, no source changes outside workflow.
## Signal contract
No runtime tags authored. Narrate actual installed public topology/replay proof from test; report failures and Rubber Duck dispositions in CI-LIBRARY-REPORT.md beside card. GitHub matrix will rerun after supervisor push.
