# PR17 coverage correctness review

Read-only diagnostic of `refactor-staging/substrate-ui` at `34f35c8c`. No source, thresholds, exclusions, Git settings, or baseline changed. This report incorporates the Architect's subsequent instruction: preserve the SAME coverage for this refactor, rather than require 90% across relocated code. No runtime emissions claimed.

## Findings

The failed measurement is real but its interpretation needs care. PR CI reports 10,621 changed measured lines, 5,719 missing, 46% differential coverage. Whole-tree Istanbul reports statements 49.74% (6242/12549), branches 39.71% (3840/9668), functions 40.48% (1040/2569), lines 50.96% (5548/10885). Current floors are respectively 45/36/36/46. Passing those floors does not prove original coverage parity.

The CI checkout is merge `96f6545a`, merging `34f35c8c` into `0d7962b0`; local `origin/main` is that correct base. The PR includes the entire original refactor, not just the latest corrective work. `c0ad4857` is an already-refactored corrective integration baseline, NOT the original pre-refactor baseline.

Original `origin/main` uses c8 12.0.0, unit globs `web/reveal/__tests__/*.spec.ts web/app/__tests__/*.spec.ts`, with floors lines 42/branches 80/functions 78. Current code uses nyc 18.0.0 and relocated unit globs. These percentages have different denominators and cannot establish parity. Commit `8fc40523` documents the switch: c8 counted comments/blanks as code and unloaded files as one function/branch; the newly measured Istanbul levels then were lines46.2/functions36.8/branches37.0. Those figures are historical evidence after refactoring had begun, not original-main coverage.

Installed diff-cover 12.0.0 does NOT disable rename/copy detection. Its command is `git -c diff.mnemonicprefix=no -c diff.noprefix=no diff --no-color --no-ext-diff -U0 origin/main...HEAD`. Neither `--no-ext-diff` nor `-U0` disables renames. No local diff.renames/renameLimit override was found. Increasing renameLimit alone did not rescue representative moves. Extensive reformatting reduces Git's textual similarity: at `-M20%`, the following mappings emerge:

| Original | Current | Git similarity | Current diff coverage |
| --- | --- | --- | --- |
| web/app/FindBar.tsx | web/surface/FindBar.tsx | 47% | 0% |
| web/app/ContextMenu.tsx | web/window/ContextMenu.tsx | 26% | 0% |
| web/app/Dialogs.tsx | web/window/Dialogs.tsx | 29% | 0% |
| web/app/StudioPage.tsx | web/window/pages/StudioPage.tsx | 20% | 0% |

Default web diff has 249 renames, 183 additions, 131 deletions, 9 modifications; `-M20%` produces 345 renames, 87 additions, 35 deletions, 9 modifications. This is useful diagnostic evidence, not a safe semantic exemption: a low threshold can pair unrelated code, while reformatted lines still appear changed. Copy detection and higher renameLimit are not a demonstrated solution. Splits and extracted handlers cannot be represented completely by one-to-one rename detection.

For example, Dialogs retains the settings/end-session implementation but changes imports from `./state/dialogs` and `./state/settings` to the new owners, expands imports, and wraps/reformats its body. Its zero coverage means the unit run does not exercise those measured paths, not that all 686 physical lines are newly authored behavior. Conversely, moved/extracted session and application handlers require assertions for their ownership and callback wiring; excluding every relocated file would hide genuine changes. `web/workspace/file_changes.ts` and `web/window/window_keys.ts` report 100%, demonstrating existing meaningful tests can follow relocated owners.

## Correct bounded next step under the revised requirement

1. Produce paired coverage on original `0d7962b0` and current `34f35c8c`, on the same OS/Node and pinned nyc/tsx toolchain. Apply the SAME current instrumentation include/exclude rules to both; select each tree's actual test paths. Use isolated checkouts and external diagnostic configuration, keeping original production files unchanged. Preserve raw Istanbul/LCOV and exact counts. Do not compare original c8 percentages to current Istanbul percentages.
2. Enforce non-regression of the four whole-tree ratios against that measured original baseline, without rounding downward into a convenient current floor. Preserve the existing fixed floors too. This is the minimal concrete parity rule; the report cannot honestly supply an exact new threshold until the paired measurement exists.
3. Because aggregate gains can conceal lost coverage elsewhere, review old/new owner mappings for previously exercised code and verify moved tests still execute their corresponding paths. Use token-aware matching only as an audit aid, retaining unmatched and changed behavior for explicit review. Exercise changed ownership and wiring with assertions. Do not count imports or renders alone as sufficient behavioral tests.
4. Scope the exception explicitly to PR17 and the measured baseline/current revisions; normal future PR differential coverage remains90%. A parity job for this PR can replace its raw relocation-inflated differential check. Do not globally set diff-cover to46 or50.96: one is differential current output and the other is whole-tree current output, neither an original coverage baseline.

This needs a small measurement/policy implementation and paired runs first, not thousands of speculative tests. If parity fails, add targeted tests at the identified lost paths before merging. Exact repair effort is unknown until those paired reports exist. Under the former unchanged90% differential requirement, the present report needs at least4,657 additional measured changed lines exercised (allow at most1,062 missing of10,621). That is a broad test program across components/editor/transport/controller behavior, not a small rename-config correction; thousands of newly covered source lines do not directly imply thousands of test lines.

## Mounted coverage capability

The existing unit suite includes real React mounting in jsdom, for example `web/views/__tests__/language_view_switch.spec.ts`: createRoot, React.act, real RunController, interaction and render assertions. Tests added to included unit globs automatically contribute to nyc. This is the bounded route for component and extracted callback coverage.

The Playwright harness drives real Chrome/Electron, but searches of harness/web/scripts found no `startJSCoverage`, `__coverage__`, Istanbul collection, or V8-to-Istanbul bridge. Vite configuration has no coverage instrumentation. Harness 'coverage' refers to vocabulary/signal coverage, not source LCOV. Browser runs cannot currently improve this gate. Integrating browser coverage requires instrumentation or source-mapped V8 conversion, collecting all relevant pages/windows, and merging into the same source-normalized report before the gate. That is a separate engineering task, not an existing switch.

## Reproduction

Run in `worktrees/modular-refactor/refactor-staging/substrate-ui`:

```sh
git log -1 --format='%h %s' origin/main
git diff --name-status origin/main...HEAD -- web
git -c diff.renameLimit=10000 diff --name-status origin/main...HEAD -- web
git diff -M20% --name-status origin/main...HEAD -- web
git show origin/main:package.json
git show 8fc40523 --format=fuller --stat
cat .nycrc.json
sed -n '155,190p' .github/workflows/ci.yml
uvx --offline --from diff-cover==12.0.0 python -c 'import diff_cover.git_diff,inspect; print(inspect.getsource(diff_cover.git_diff))'
rg -n 'Coverage summary|Statements.*%|Branches.*%|Functions.*%|Lines.*%' /tmp/substrate-ui-pr-web.log
rg -n 'startJSCoverage|__coverage__|istanbul|v8-to-istanbul' harness web scripts --glob '!*.gen.ts'
```

The final search exits1 (no collector found). No expensive suites were rerun; exact CI measurements above come from the supplied actual PR log. No local project LCOV existed in the staging tree.

## Rubber Duck disposition

No runtime signal sequence was generated. Measurement artifact: a broad textual diff counts formatting and relocated bodies as changed; original and current coverage engines differ. Uncovered behavior: many components and callback paths have no unit execution, even if unchanged; passing harness signals do not populate source coverage. Resolved here: diff-cover does not disable renames, and arbitrary46% is not parity. Outstanding: paired same-tool original/current measurement and targeted behavioral mapping are required before claiming the Architect's same-coverage requirement passes.
