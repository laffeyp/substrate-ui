# Sprint 633 — `git_workspace_label` checks the label, not the path

```yaml
---
id: 633
status: closed
phase: analysis-tooling wave D
pass_kind: observation
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (found while running card 631's observation contract)
---
```

## scope

`harness/shakeout/git_workspace_label.ts` checks that a git workspace's row in the window reads the label "git" and does not claim the folder is a worktree. Line 39 tests `cells.join(" ").includes("worktree")`: it joins every cell of the row, and one cell is the workspace's absolute path. Run from a checkout whose path contains "worktree" (this one is `…/worktrees/analysis-tooling/substrate-ui`), the gate fails whatever the window shows: on 2026-12-04 it failed identically on vite 5.4.21 and vite 8.4.1 (`runs/packaged/sprint-631-20261203T234333/14-git-label-vite8.log`, `17-git-label-vite5.log`), the row reading `["▸", "<path …/worktrees/…>", "git", "0 sessions"]`. Change the check so it reads the label cell and the cells that are not the path, keeping what the gate means to catch (the row saying "worktree" when the folder is not one). Kit Addendum A4: a gate is code, held to the same bar. Verifiable property: the gate passes from this worktree; a planted label of "git worktree" in the window's row fails it.

**Verify first:** read the gate in full and the window code that renders the row (search `web/` for the label it reads), to know which cell is the label and which the path.

## prerequisites

- none

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `harness/shakeout/git_workspace_label.ts` — read in full.
- The `web/` component that renders the workspace row and its label (find it from the gate's selectors).

## signal contract

### Emits

None change.

### Consumes

- The window's workspace row.

### Invariants

- Only `harness/shakeout/git_workspace_label.ts` changes. The window code does not change (the plant is reverted).

## artifact contract

### Files created

- `process/signal_reports/sprint-633-report.md`.

### Files modified

- `harness/shakeout/git_workspace_label.ts`.

### Content assertions

- The check no longer joins the path cell into the text it searches.

### Command exit codes

Logs to `runs/packaged/sprint-633-<stamp>/NN-<name>.log`, each ending `exit=<n>`, under bash with `set -o pipefail`.

- `npm run build`: exit 0.
- `npx tsx harness/shakeout/git_workspace_label.ts`: exit 0.
- Plant: in the window code, make the row's label read "git worktree" for a git folder; `npm run build`; the gate exits non-zero; revert and rebuild.
- `npm run lint`, `npx tsc -p harness`: exit 0.
- `uvx pre-commit@4.7.0 run --all-files`: exit 0 (report as not run if denied).

## observation contract

### UI driving steps

- The gate's own steps.

### Expected log substrings

- `git_workspace_label: ok`; for the plant, the failure naming the label.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None.

## done criteria

The gate passes or fails on what the row's label says, wherever the checkout lives.

## notes

- Do not commit or push. Do not quit or open either installed app. Never `pkill`.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers the gate and the code it reads.
- [x] Signal contract states nothing changes.
- [x] Artifact contract is gradable.
- [x] Observation contract present.
- [x] Sprint sweet spot: one file; one concept.
