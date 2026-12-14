# Paired GitHub PR integration
Status: active. Architect authorizes merge (2026-12-14), asks route appropriate to CI.
## Scope
Prepare paired refactor/topology-foundation-r5 PRs; fetch latest main; merge main into UI branch locally to resolve planning-only conflicts, preserve incoming conflicting document editions in a dated process archive and retain current execution editions at canonical paths. Carry original planning worktree's complete corrective documents and append-only blackboards into candidate history, retaining candidate's corrected WORKING_AGREEMENT. Preserve dirty main worktree/user files in place. No production-source edits during document integration. Runtime fixes already accepted at UI63601e16/libraryd79d0e65. Do not blanket-add raw runs.
## Artifact contract
Both GitHub PRs must pass all configured CI jobs, including UI PR-only 90% changed-line coverage. UI uses same-named library branch. No branch deletion before UI landing. Local merge conflicts resolved with immutable archived alternate bytes and manifest. Verify production tree bytes unchanged by planning reconciliation. Commit hooks apply. Merge via GitHub merge commits only after current SHA checks pass; library first, UI second. No admin bypass. Verify main remote heads and run resulting main CI; local main sync must preserve existing dirty/untracked files.
## Signal contract
No new production signals. Preserve prior MERGE-FIXES runtime evidence; report actual PR/check/merge identifiers and disposition.
## Observation contract
Read actual workflows and GitHub checks; pushes trigger branch CI, PRs additionally changed-line gates. Library Linux/macOS Python3.12/3.13/3.14 matrix. UI server coverage, full hooks, web coverage/build, dependency audit and secrets scan. No claim GitHub covers local real Electron/model tests; retain previous local evidence.
## Correction mechanism
Diagnose red checks and fix bounded root cause; no blind reruns or weakening thresholds. If GitHub capability prevents merge, surface exact blocker. Any source correction gets separate bounded card and relevant local verification.
