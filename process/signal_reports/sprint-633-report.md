# SIGNAL_REPORT — Sprint 633 (git_workspace_label checks the label, not the path)

## 1. Observed

### scope_confirmation

The gate joined every cell of the records-page workspace row, including the absolute path, and searched the result for "worktree". A checkout under `.../worktrees/...` therefore failed whatever the label said. The change makes the search skip the path cell.

### work_performed

- Read `harness/shakeout/git_workspace_label.ts` and the row's source, `web/app/RecordsPage.tsx:53-59`. The row's children are four spans: chevron, `ws.path`, `ws.shapeLabel`, `ws.countLabel`. Cell index 1 is the path, 2 is the label. The label comes from `shapeLabel()` in `web/app/derive/records.ts:88-90` (`worktree` shape renders "git").
- Edited `harness/shakeout/git_workspace_label.ts`: the "worktree" search now runs over `cells.filter((c, i) => i !== 1)`, the label check on `cells[2]` is unchanged, and the failure message names "outside the path".
- Planted `"git worktree"` as the label in `web/app/derive/records.ts`, rebuilt, ran the gate (fails), reverted the plant, rebuilt, reran the gate (passes). `git diff web/` is empty after the revert.
- Ran build, lint, harness tsc, pre-commit.

### signal_trace

No tag changes; the card declares none. Narrated: the window's records row emitted the same cells before and after.

### signal_trace_tags

None.

## 2. Expected

Signal contract: Emits none. Expected the gate to pass from this worktree and to fail on the planted label.

## 3. Delta

### dual_contract_self_grade

Signal contract: pass (nothing declared).

Artifact contract (logs in `runs/packaged/sprint-633-20261204T000251/`):

| step | command | exit | result |
|---|---|---|---|
| 00 | `npm ci` | 0 | 685 packages added, vite 8.4.1 |
| 01 | `npm run build` | 0 | `built in 493ms` |
| 02 | `npx tsx harness/shakeout/git_workspace_label.ts` | 0 | `git_workspace_label: ok`, row `["▸","<path under worktrees/>","git","1 session"]` |
| 03 | `npm run build` with plant | 0 | `built in 143ms` |
| 04 | gate with plant | 1 | `FAIL — the row reads [..., "git worktree", "0 sessions"]; want the label "git" and no "worktree" outside the path` |
| 05 | `npm run build` after revert | 0 | `built in 144ms` |
| 06 | gate after revert | 0 | `git_workspace_label: ok` |
| 07 | `npm run lint` | 0 | |
| 08 | `npx tsc -p harness` | 0 | |
| 09 | `uvx pre-commit@4.7.0 run --all-files` | 0 | every hook Passed |

Content assertion: the searched text no longer includes the path cell (`i !== 1`). Pass.
Invariant: only `harness/shakeout/git_workspace_label.ts` changed (`git status` shows it modified, plus `package.json`/`package-lock.json` from card 631). `web/` has no diff.

overall: pass

### blackboard_append

Not written (the lead owns BLACKBOARD.md).

## 4. Hypothesis

### rubber_duck_observations

Sequence narration: the gate opened a git folder over the API, opened the records page, read the folder's row, and tested cells 0, 2, 3 for "worktree" and cell 2 for "git".

- Observation 1 (payload anomaly): the first gate run printed `Downloading Electron binary...` before the pass line, and the row read "1 session" on that run and "0 sessions" on later runs. Disposition: recorded, not diagnosed here. Neither affects the label check. The "Downloading" line comes from `launchArgs()` in `harness/shakeout/lib/electron.ts`, not read in this card.
- Observation 2: the check identifies the path cell by position (index 1). A change to the row's span order in `RecordsPage.tsx` would move it. The label read already depends on index 2, so this adds no new coupling.

### status_and_blockers

status: complete

### artifact_payloads

```ts
// path: harness/shakeout/git_workspace_label.ts (changed lines)
    // Cells are [chevron, path, label, count]. The path cell is left out of the text searched: a checkout
    // whose own path contains "worktree" must not fail a gate about what the label says.
    const label = cells[2];
    const textCells = cells.filter((c, i) => i !== 1);
    if (label !== "git" || textCells.join(" ").includes("worktree")) throw new Error(`the row reads ${JSON.stringify(cells)}; want the label "git" and no "worktree" outside the path`);
```
