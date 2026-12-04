# Sprint 639 report: least-privilege token permissions in `ci.yml`

status: complete-partial; two graded commands not run (actionlint, pre-commit), see Command results.

## The three alerts

Read with `gh api 'repos/laffeyp/substrate-ui/code-scanning/alerts?per_page=100'`, rule `actions/missing-workflow-permissions`, all three `open`:

| Alert | Lines in `.github/workflows/ci.yml` (as analysed) | Job at those lines |
|---|---|---|
| 1 | 25-40 | the first job, `server-tests` at that commit |
| 2 | 41-65 | the second job |
| 3 | 66-103 | the third job |

The alerts locate three jobs. The file at `HEAD` has four (`server-tests`, `web`, `audit`, `secrets`), so the analysed commit predates the `secrets` and `audit` jobs. The line ranges no longer match the file. The card's "three alerts, four jobs" holds; they are the same file at two commits.

## Permission per job

All four jobs get `contents: read`, set once at the top level; no job has its own `permissions` key.

| Job | Needs | Reason |
|---|---|---|
| `server-tests` | `contents: read` | Two `actions/checkout@v5` steps (this repository; public `laffeyp/substrate`), `astral-sh/setup-uv`, `uv`, `uvx diff-cover`. No step calls the GitHub API with the token. |
| `web` | `contents: read` | Same checkouts, `actions/setup-node`, `npm ci`, `uvx pre-commit`, npm scripts. |
| `audit` | `contents: read` | One checkout, `npm ci`, `npx audit-ci` (talks to the npm registry, not GitHub). |
| `secrets` | `contents: read` | One checkout with `fetch-depth: 0`; downloads a gitleaks release tarball by `curl` from a public URL, checks its sha256, scans the local history. |

Nothing writes to issues, pull requests, checks, packages or contents. The step that clones a public repository needs no more than read.

## Sources

- https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax, `permissions`: "If you specify the access for any of these permissions, all of those that are not specified are set to none"; `permissions` works as a top-level key "to apply to all jobs in the workflow, or within specific jobs"; `contents: read` "permits an action to list the commits".
- https://docs.github.com/en/actions/tutorials/authenticate-with-github_token: "As a good security practice, you should grant the GITHUB_TOKEN the least required access."
- https://codeql.github.com/codeql-query-help/actions/actions-missing-workflow-permissions/: with no explicit permissions "the repository permissions are used"; repositories created before February 2023 "have the default permissions set to read-write"; the fix is a `permissions` key at the root of the workflow, and "`contents: read` and `packages: read` are equivalent to the read-only default".

The page fetch for "Automatic token authentication" named in the card resolves today to the tutorial URL above; the old title is not on the page.

## Change

`.github/workflows/ci.yml`: ten lines inserted before `concurrency:` (a comment giving the reason, then `permissions:` / `contents: read`). No step changed.

## Command results

Logs in `runs/packaged/sprint-639-20261204/`.

- YAML parse with Ruby `YAML.safe_load`: exit 0 (`02-yaml-parse-ruby.log`); prints `{"contents"=>"read"}` and jobs `["server-tests", "web", "audit", "secrets"]`. The first attempt with `python3 -I` and PyYAML failed with exit 1, `ModuleNotFoundError: No module named 'yaml'` (`01-yaml-parse.log`); PyYAML is not installed and installing is out of scope.
- `uvx --from actionlint-py actionlint .github/workflows/ci.yml`: not run. The shell call that held it, `uvx pre-commit@4.7.0 run --all-files` and the first YAML parse as one command, was denied by the permission classifier. The command was not retried or split.
- `uvx pre-commit@4.7.0 run --all-files`: not run, same denial.

## Dual contract

- Signal contract: no emits; pass.
- Artifact contract: `ci.yml` has top-level `permissions: contents: read` [pass]; parses [pass]; actionlint [not run]; pre-commit [not run].
- The hosted run and the alerts moving to `fixed` are for the Supervisor after the push.

## Rubber Duck Pass

Sequence narration: no signals. Observations: one payload-style anomaly, the alert line ranges no longer match the file (explained above); disposition `resolved-here`, noted in this report.
