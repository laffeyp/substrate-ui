# SIGNAL_REPORT — Sprint 628

## 1. Observed

### scope_confirmation

The `npm audit --audit-level=high` step moves out of the `web` job into a new job `audit` beside `secrets`, so a red audit no longer skips the build and the client specs. Sprint 627's comment moves with the step and gains the reason for the move.

### work_performed

- Removed the audit step from `web` in `.github/workflows/ci.yml`; `Build (tsc, eslint, vite)` is again the last step of `web`.
- Added job `audit` (`ubuntu-latest`; checkout, `actions/setup-node@v4` with Node 22, `npm ci`, `npm audit --audit-level=high`), with no `needs`. The checkout has no `path:`, so `npm ci` and the audit run at the repository root.
- Moved sprint 627's comment above the `audit` job and added the sprint 628 reason (cites below).
- Ran the YAML job listing and actionlint; logs in `runs/packaged/sprint-628-20261203T232701/`.

Documentation checked (fetched from the github/docs sources, not memory):
- `jobs.<job_id>.needs`: "identify any jobs that must complete successfully before this job will run" (docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#jobsjob_idneeds; text in data/reusables/actions/jobs/section-using-jobs-in-a-workflow-needs.md). A job with no `needs` waits for none.
- Status check functions: "A default status check of `success()` is applied unless you include one of these functions" (docs.github.com/en/actions/reference/workflows-and-actions/expressions#status-check-functions).

### signal_trace

None. The card emits nothing.

### signal_trace_tags

None.

## 2. Expected

Signal contract `Emits`: none. No tags expected, none fired.

## 3. Delta

### dual_contract_self_grade

**signal contract:** `Emits` empty; pass.

**artifact contract:**

- `.github/workflows/ci.yml` modified (30 insertions, 12 deletions) [pass]
- `web` steps contain no `npm audit`; `audit` has exactly one [pass; asserted in `01-yaml-jobs.log`]
- YAML parse plus job/step listing: exit 0 [pass]. Listing shows `audit` with four steps, one of them the audit.
- `uvx --from actionlint-py actionlint .github/workflows/ci.yml`: exit 0 (actionlint-py 1.7.12.25), no findings [pass]

**overall:** pass

### blackboard_append

Not written (the lead owns BLACKBOARD.md for this run).

## 4. Hypothesis

### rubber_duck_observations

**Sequence narration:** no signals; the sequence is the job listing: `server-tests`, `web` (11 steps, last is Build), `audit` (4 steps), `secrets`.

- Missing pair, order violation, vocabulary gap, payload anomaly, timing surprise, tone trace: none.
- Note: the header comment at the top of `ci.yml` still lists jobs as "`server-tests` and `web`" (it also omitted `secrets` before this card). Left as is; the card says no other change.
- The hosted behaviour (audit red, other jobs unaffected) is observed by the Supervisor after the push.

### status_and_blockers

status: complete

### artifact_payloads

The change is in `.github/workflows/ci.yml` (`git diff -- .github/workflows/ci.yml`).
