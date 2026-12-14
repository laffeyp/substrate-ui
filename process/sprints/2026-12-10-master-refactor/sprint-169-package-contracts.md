---
id: 169
card: direction review 14, plan section 7's two missing substrate contracts run in the hook and in CI
status: closed
pass_kind: functional
---

# Sprint 169 — the package's last two contracts are checked

## scope

Plan section 7 lists two substrate contracts that neither `substrate/.githooks/pre-commit` nor `substrate/.github/workflows/ci.yml` runs:

- "Nothing in the package imports `examples`, `research` or a name containing `daemon`, `pane` or `substrate-ui`." The rule "starts with a baseline holding `cli/_daemon.py` and its three importers, which empties when B17 moves the program's verbs out." Today the importers of `cli/_daemon.py` are `cli/builder.py`, `cli/chat.py`, `cli/daemon.py` and `cli/session.py` (and `cli/chat.py` imports `.daemon`): hold exactly what exists, by file, nothing wider.
- "String loads are banned by a grep for `import_module`, `__import__` and `spec_from_file_location` outside `cli/`." The `importlib` package itself is allowed. Today `src/substrate` holds none outside `cli/`.

Add both as checks over `git ls-files` (plan section 7: checks search tracked files, never the working tree), as an import-linter contract where import-linter can express it (read its documentation on `forbidden` contracts and `include_external_packages` first, and cite it in the commit message) and as a small script where it cannot. Run both in substrate's pre-commit hook and in its CI job. Record each in substrate's home registry.

## where to work

substrate branch `card/package-contracts` from `modular-refactor`, worktree `../card-package-contracts`; `uv sync --extra dev`. Logs in `/private/tmp/claude-501/s/562307510800/scratchpad/package-contracts/`. Push; merge nothing until the branch's CI run is green. Never `--no-verify`; never bare `git stash`. Commit messages carry no attribution. No new comments beyond a script's docstring. Run checks without piping them. Do not touch branch `card/tool-names-full-words`. If a permission check refuses an action, stop and report it; try no other route. Stop within an hour.

## the tests to run

Each check on today's tree exits 0. In a scratch commit (reverted, never pushed) a module under `src/substrate/agents/` importing `research`, one importing a new `src/substrate/daemon_thing.py`, and one calling `importlib.import_module` each make its check exit 1, naming the file. The hook and the branch's CI run (read with `gh run view`) show both checks running. `uv run mypy --strict src/substrate`, `uv run lint-imports`, `uv run ruff check .`. Nothing else; never the full suite.

## signal report

The commit hash; the documentation cited; the CI run id and its result per job; each command's exit code and last line.

## close

Closed 2026-12-12 on CI evidence. substrate `54554fbc`, and on the merge `check_package_names.py`'s git helper names its parameter `arguments` (the name check caught `args`). An import-linter `forbidden` contract keeps the package from importing `examples` or `research` (`include_external_packages = true`; grounds: import-linter 2.11 `docs/contract_types/forbidden.md`, `docs/get_started/configure.md`, and `docs/contract_types/index.md` on wildcards, which cannot match part of a name). `scripts/check_package_names.py` fails on any import whose dotted name has a part containing `daemon`, `pane` or `substrate-ui`, over `git ls-files src/substrate`, with a baseline of six pairs that B17 empties: `cli/builder.py`, `cli/chat.py`, `cli/daemon.py` and `cli/session.py` onto `cli._daemon`, and `cli/chat.py` and `cli/__init__.py` onto `cli.daemon`. `scripts/check_string_loads.sh` fails on `import_module`, `__import__` or `spec_from_file_location` outside `cli/`. Both run in the commit hook and as CI steps. Staged violations (an `agents/` module importing `research`, one importing a new `daemon_thing`, one calling `importlib.import_module`) made each check exit 1 naming the file, and the hook refused the commit; nothing was committed or pushed. Card-branch run 48993061074 and merged-branch run 48994036653 passed all six jobs.
