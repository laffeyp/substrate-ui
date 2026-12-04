# Signal Report: Sprint 634 (the dependency audit with a named allowlist for tar)

## 1. Observed

### scope_confirmation

Replace the `audit` job's `npm audit --audit-level=high` with audit-ci, allowlisting tar's advisory ids by name, so the job passes on today's lockfile and fails on any other advisory at high or critical.

### work_performed

- Read audit-ci's README at tag v7.1.0 (the latest published release) and `npm view audit-ci`; installed `audit-ci@7.1.0` exact-pinned, dev (`npm install --save-dev --save-exact`, exit 0).
- Ran `npm audit --json` for the ids: tar 7.5.24 carries 19 advisories, 18 high and 1 moderate (GHSA-p96f-8xj2-g85p).
- Wrote `audit-ci.jsonc` with `"high": true`, `"report-type": "summary"` and the 18 high ids, each with a comment line (severity, range, title) and a header giving the reason and the revisit condition.
- Changed `.github/workflows/ci.yml` (the `audit` job's command, name, comment, and the file's header line) and `WORKING_AGREEMENT.md` ("Dependency policy").
- Ran the positive and negative trials and the hooks.

### signal_trace

None; the card's `Emits` is empty.

### signal_trace_tags

None.

## 2. Expected

`Emits: None`. Expected: exit 0 on the lockfile; non-zero with one id removed; the YAML parses; the hooks pass.

## 3. Delta

### dual_contract_self_grade

**signal contract:** no tags declared, none fired. pass.

**artifact contract** (logs in `runs/packaged/sprint-634-20261204T002834/`):

- `npx audit-ci --config audit-ci.jsonc`: exit 0 (`02-audit-ci.log`). Tail: "Found vulnerable allowlisted advisories: GHSA-25mm-r35j-6hgm, ... GHSA-xm6h-2993-3ch9." then "Passed npm security audit." pass.
- Same command on a copy of the config without GHSA-9hmx-4f52-v64x (`03-audit-ci-minus-one.log`): exit 1. Tail: "Found vulnerable advisory paths: GHSA-9hmx-4f52-v64x|tar", "Failed security audit due to high vulnerabilities.", "https://github.com/advisories/GHSA-9hmx-4f52-v64x". The real `audit-ci.jsonc` was never edited for this; the copy is `audit-ci.minus-9hmx.jsonc` in the log folder. pass.
- `python3 -c "yaml.safe_load(open('.github/workflows/ci.yml'))"`: exit 0 (`04-yaml.log`). pass.
- `uvx pre-commit@4.7.0 run --all-files`: exit 0, 13 hooks Passed (`05-precommit.log`). pass.
- `package-lock.json`: 175 lines added, 0 removed; 15 new `node_modules` entries (audit-ci and 14 dependencies); no existing entry changed (`git diff --stat`). `package.json`: one line, `"audit-ci": "7.1.0"`. pass.
- Content assertion: `audit-ci.jsonc` lists 18 ids, each with a comment. See deviation below. Partial against the card's wording.

**overall:** pass, with the deviation below.

### blackboard_append

Not written (builder instruction: do not edit BLACKBOARD.md). Entry for the Supervisor: agent-resolved, 19th tar advisory (moderate) left off the allowlist; grounds: project, card 634 invariant "tar's advisory ids"; practice, audit-ci's own output "Consider not allowlisting advisory: GHSA-p96f-8xj2-g85p" for an advisory under the threshold. Revisit if the job's level drops to moderate.

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** no signals fired; the trace is the command sequence: install (exit 0), audit-ci with the full allowlist (exit 0), with one id removed (exit 1 naming it), YAML parse (exit 0), hooks (exit 0).

**Observations:**

- Vocabulary gap / payload anomaly: none.
- The card says the allowlist holds 19 ids ("tar's 19 GHSA ids") and that it lists "exactly the tar advisory ids `npm audit` reports today". `npm audit --json` reports 19 tar advisories, 18 at high and 1 at moderate. With all 19 listed, audit-ci prints "Consider not allowlisting advisory: GHSA-p96f-8xj2-g85p." (first run, `02-audit-ci.log` before the edit). Disposition: resolved-here; the moderate id is left off, and the file's header and `WORKING_AGREEMENT.md` say why. The card's "19" counted tar's advisories, 18 of which can fail `--high`.
- audit-ci 7.1.0 depends on `event-stream` 4.0.1 (exact pin), the package name behind the 2018 flatmap-stream incident (compromised release 3.3.6). 4.0.1 is a later release; the lockfile integrity hash is recorded. Disposition: recorded in `WORKING_AGREEMENT.md`; no action.
- Version: the main-branch README describes v8 (Node >=22.12, ESM only), and `main`'s package.json reads 8.0.0-beta.1, which is not on npm. `npm view audit-ci versions` ends at 7.1.0. 7.1.0 is the pin. Revisit when 8.x publishes.
- The "unused allowlist entry" report was not exercised: audit-ci's `--show-not-found` (default true) is documented in its README options table, and no test here removed a tar advisory. Not confirmed by a run.

**Dispositions:** as above.

### status_and_blockers

status: complete (the 19-versus-18 deviation is stated above)

### artifact_payloads

- `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/analysis-tooling/substrate-ui/audit-ci.jsonc`
- Modified: `package.json`, `package-lock.json`, `.github/workflows/ci.yml`, `WORKING_AGREEMENT.md`.

Sources read: https://raw.githubusercontent.com/IBM/audit-ci/v7.1.0/README.md (Requirements: Node >=16; Options table: `-h --high`, `-a --allowlist`, `--config`, `--show-found`, `--show-not-found`, `--report-type`; Allowlist formats: strings and NSPRecord objects with `notes`/`expiry`; JSONC config with comments), https://github.com/IBM/audit-ci, https://www.npmjs.com/package/audit-ci (version 7.1.0 via `npm view`).
