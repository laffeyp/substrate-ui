---
id: 243
card: test-harness 2f F11
status: pending
phase: 6
pass_kind: rewrite
---

# Sprint 243 — Python checks discover source from the tree

## scope

Replace hand-maintained source lists in scripts/check_complexity.py and
scripts/check_dead_code.py with discovery of the repository's Python packages and
top-level modules. A new package is checked without editing a list; a deleted module
is no longer passed to Ruff or Vulture. Preserve generated/fixture exclusions and
existing tools, thresholds and baseline semantics.

## prerequisites

Sprint 236 closed. First-wave card, no other dependency. O-16 later deletes
substrate_boundary.py; this card makes the checks tolerate that deletion naturally.
Current code already scans orchestration and command_line; the remaining work is tree
discovery, not adding those names to another list.

## context_files

Read only kit AGENTS.md, this card, additional supervisor instructions and source.
User overrides the kit's broader startup reading.
- scripts/check_complexity.py, check_dead_code.py
- scripts/baselines/entries.py
- tests/test_check_complexity.py, test_check_dead_code.py, test_check_baseline_gates.py
- scripts/complexity_baseline.json, dead_code_baseline.json
- ruff.toml, knip.jsonc, vulture_whitelist.py (read only)

## signal contract

No product signals. Check command diagnostics and exit codes remain their contract:
new/unallowed finding fails, stale entry fails, prune only removes/lowers existing
entries. Existing finding identities and notes remain intact.

## artifact contract

Modify the two check scripts and their focused existing tests. A shared discovery
module scripts/python_sources.py is allowed if needed so both tools use one scope.
If added, tests/test_python_sources.py is allowed; supervisor owns its registry entry.
This card and scripts/baselines/entries/test-harness-2f-F11.json are allowed.
No product, Knip, whitelist or shared baseline edits without reporting first.

Discover live top-level Python modules and packages from the tree, including nested
package modules and existing scripts coverage. Exclude signals_gen.py (generated) and
harness/fixtures, plus non-source environment/vendor/build folders. Do not broaden to
every stored Python-looking artifact in the repository. Ground package detection and
scope exclusions in the actual tree, not a replacement list of product package names.
Vulture keeps its whitelist input and confidence threshold. Ruff keeps C901 limit 10.
Preserve subprocess exit checking; missing, malformed or failed tool output cannot pass.

Meaningful discovery regressions use a scratch tree: add an unknown package/module,
verify inclusion, remove the module and verify omission, include nested package code,
and show generated/fixture files remain excluded. A planted excessive-complexity or
unused-name finding in discovered code must reach the real check's diagnostics, with
no new baseline entry. Test the command path, not only a duplicated list function.

Run prune against temporary copies of today's baselines to demonstrate it adds nothing.
Represent any required removals/reductions in the per-card entry file; preserve notes.
If newly covered real code fails, report exact findings before touching extra files or
considering a scope change. Do not suppress findings or grow a baseline for a green run.
Files remain below 500 lines at 100 columns; full-word new names and file headers only.

## observation contract

Report discovered scope before/after, positive inclusion/deletion/exclusion evidence,
and the planted finding's nonzero exit. Both checks on today's tree must exit 0 after
permitted pruning, with no added or increased allowance.

## command exit codes

Only focused changed check/discovery tests: 0. Both actual check scripts: 0 after
permitted pruning; planted scratch violation: nonzero. Normal hooks: 0. No application
build, broad gates, full unit or Python suite. Retain existing baseline/check tests.
Run `npx tsx scripts/smallest_test_set.ts --base a95be77a --run` and record its result.

## done criteria

No hand-listed product modules/packages; both tools cover discovered source, tolerate
removed modules, preserve exclusions and fail on planted violations. No allowance grows.

## self-review checklist

- [x] One shared source-scope decision used by two tools.
- [x] Real checker diagnostic and tree-change tests.
- [x] Existing baseline contract and generated/fixture boundaries preserved.
- [x] Several files are the two consumers and focused tests of one discovery rule.
- [x] Minimal tests only; full stage verification later.

## where to work

Use only paired card/python-check-scope worktrees. Report intended discovery/exclusion
rules before edits, then continue. Push every commit with normal hooks; no merge or
hook bypass. Commit card/report, leave pending. Report extra-file needs before edits.

## signal report

Commits, exact commands/exits, discovery and planted-failure evidence, baseline diff.
Rubber Duck Pass for diagnostics: missing result, ordering, vocabulary, payload, timing,
tone. One shot, final report then stop; supervisor integrates and closes.

### F11 builder result

Implementation commit `635d21d4` on `card/python-check-scope`. The normal commit hooks
exited `0`, including `complexity-python`, `dead-code`, Ruff, and the baseline gates.

Both analyzers receive sorted working-tree file paths. Top-level packages use the
`__init__.py` marker used by the current packages. The `scripts/` tree also qualifies,
including its nested maintenance modules. Discovery skips the generated `signals_gen.py`,
fixtures, archived and test artifacts, output, environments, vendor files, and symlinks.
Vulture adds `vulture_whitelist.py` once as its analyzer input.

Ruff grew from 194 to 195 inputs. It added `scripts/baselines/entries.py` and
`scripts/python_sources.py` and excluded `signals_gen.py`. Vulture grew from 195 to
196 inputs, including the whitelist, with the addition of `scripts/python_sources.py`.

| Command | Exit | Result |
| --- | ---: | --- |
| Focused pytest command below | 0 | 70 passed. |
| `npx tsx scripts/smallest_test_set.ts --base a95be77a --run` | 0 | 88 passed in 10 files. |
| `uv run --project ../substrate python scripts/check_complexity.py` | 0 | Empty stdout. |
| `uv run --project ../substrate python scripts/check_dead_code.py` | 0 | Empty stdout. |
| Ruff lint command below | 0 | All checks passed. |
| Ruff format command below | 0 | All five files already formatted. |
| `git diff --cached --check` | 0 | Empty stdout. |
| `git push --set-upstream origin card/python-check-scope` | 0 | Published implementation. |

```sh
uv run --project ../substrate python -m pytest tests/test_check_complexity.py \
    tests/test_check_dead_code.py tests/test_check_baseline_gates.py
uv run --project ../substrate ruff check scripts/python_sources.py scripts/check_complexity.py \
    scripts/check_dead_code.py tests/test_check_complexity.py tests/test_check_dead_code.py
uv run --project ../substrate ruff format --check scripts/python_sources.py \
    scripts/check_complexity.py scripts/check_dead_code.py tests/test_check_complexity.py \
    tests/test_check_dead_code.py
```

The scratch-tree Ruff test drove `check_complexity.main([])` through the real tool and
asserted these diagnostics, followed by exits `1`, `1`, and `0` across the initial run,
root module deletion, and nested module deletion.

```text
fresh_module.py:1 planted complexity 11 (not in baseline)
fresh_package/nested/module.py:1 planted complexity 11 (not in baseline)
```

An inline `uv run --project ../substrate python -` probe ran `check_dead_code.main([])`
against the real Vulture subprocess with Knip isolated to an empty result. It produced
the same exit sequence for the equivalent unused-name violations, with overall probe
exit `0`.

```text
fresh_module.py:1 unused variable planted_root (not in baseline)
fresh_package/nested/module.py:1 unused variable planted_nested (not in baseline)
```

In both probes, the second run reported only the nested module. The final run had
empty diagnostics even though planted violations in generated, fixture, and build
files were still present. The test and probe left the scratch baselines absent.

The prune probe ran `uv run --project ../substrate python -`, copied each baseline to
a temporary directory under `scripts/`, switched each check's `BASELINE` to its copy,
then called each check's `main(["--prune"])`. Both writes and the probe exited `0`.
The resulting files were byte-identical, with 40 complexity entries and 61 dead-code
entries. Additions, removals, and allowance reductions were all zero. F11 requires
zero per-card baseline entries.

### Rubber Duck Pass

- Missing result. Both current-tree checks exited `0`. Each planted source violation
  had its expected diagnostic. An empty Vulture report accompanying exit `3` fails.
- Ordering. The planted results appeared in path order, then disappeared in deletion
  order. Existing verdict tests exercise the ordering of findings and stale entries.
- Vocabulary and payload. Diagnostics retained the existing path, line, finding,
  and `(not in baseline)` wording. Malformed Ruff reports and malformed Knip issue
  containers fail.
- Timing. Discovery picked up the added sources on the first run and reflected each
  deletion on the next invocation.
- Tone. Tool and baseline diagnostics retain the existing terse style.

## Supervisor correction assignment — 2026-12-13

The original card omitted master section 7's explicit contract: every file-searching
check uses `git ls-files`, never a recursive scan of working-tree output. This correction
supersedes the earlier working-tree interpretation. `python_sources` must derive its
candidates from checked git ls-files output (NUL-delimited for path safety), retain the
existing module/package/scripts scope and exclusions, and omit tracked paths deleted
from disk. Newly staged unknown modules/packages must be included without list edits;
untracked or ignored scratch/output files must not affect checks. Git command failure
must fail clearly, not silently yield an empty pass. Preserve regular-file/symlink safety.

Use real scratch git repositories in discovery/checker tests, stage the intended source,
prove unknown package inclusion, deletion omission, and untracked/ignored exclusion.
Preserve real Ruff/Vulture planted-violation observations and baseline no-growth proof.
Allowed files are the existing six implementation/report paths and, if useful, a focused
tests/test_python_sources.py. No baseline, whitelist, product or shared-config changes.
Read relevant sources fully first. Run only directly affected tests, actual two checker
commands, and smallest_test_set against 54072592 with normal hooks. Commit/push explicit
paths on card/python-check-scope, append exact evidence to this card, report and stop.
No blackboard edits, other worktrees, merges or additional agents.

### F11 tracked-source correction result

The shared selector reads `git ls-files -z -- '*.py'` with exit checking. A live tracked
or staged `__init__.py` qualifies its top-level package. Root modules and nested
`scripts/` files retain their prior scope. The selector omits missing files, directories
in place of files, symlink files and ancestors, hidden paths, and the existing
fixture, generated, and output exclusions. It sends sorted worktree paths to the tools.

The current checkout has the same paths before and after the correction. Ruff reads
195 sources. Vulture reads 196 inputs with its whitelist. Both set differences are empty.

| Command | Exit | Result |
| --- | ---: | --- |
| Regression command below, before the selector change | 1 | 4 failed, 44 deselected. The old selector reported untracked/ignored findings and treated an untracked initializer as a package marker. An invalid repository returned without failing. |
| Regression command below, after the selector change | 0 | 4 passed, 44 deselected. |
| Focused pytest command below | 0 | 73 passed. |
| `npx tsx scripts/smallest_test_set.ts --base 54072592 --run` | 0 | 90 passed across nine Python test files. |
| `uv run --project ../substrate python scripts/check_complexity.py` | 0 | Empty output. |
| `uv run --project ../substrate python scripts/check_dead_code.py` | 0 | Empty output. |
| Ruff and format commands below | 0 | All checks passed. All three files already formatted. |
| `git diff --cached --check` | 0 | Empty output. |

```sh
uv run --project ../substrate python -m pytest -q \
    tests/test_check_complexity.py tests/test_check_dead_code.py \
    -k 'reports_new_modules or reports_staged_modules or handles_git_path_delimiters or reports_git_failure'
uv run --project ../substrate python -m pytest -q tests/test_check_complexity.py \
    tests/test_check_dead_code.py tests/test_check_baseline_gates.py
uv run --project ../substrate ruff check \
    scripts/python_sources.py tests/test_check_complexity.py tests/test_check_dead_code.py
uv run --project ../substrate ruff format --check \
    scripts/python_sources.py tests/test_check_complexity.py tests/test_check_dead_code.py
```

Both scratch Git repositories staged the root module and unknown package, then planted
separate violations in untracked and ignored files. With real Ruff and real Vulture
(Knip isolated to an empty finding set for the scratch test), each check initially
returned `1` with exactly these two findings for its tool.

```text
fresh_module.py:1 planted complexity 11 (not in baseline)
fresh_package/nested/module.py:1 planted complexity 11 (not in baseline)
fresh_module.py:1 unused variable planted_root (not in baseline)
fresh_package/nested/module.py:1 unused variable planted_nested (not in baseline)
```

Deleting the root module on disk left the staged nested finding and exit `1`.
Deleting the nested module left empty diagnostics and exit `0`. The excluded
violations remained present and neither scratch baseline was created. The path
regression preserved a tracked filename containing quotes and a newline, skipped
symlinks, and skipped a tracked module whose only package marker was untracked.

A direct `PYTHONPATH=scripts uv run --project ../substrate python -` probe called
`python_sources` in a temporary non-Git directory. Python exited `1` and printed
`python_sources: git ls-files exited 128: fatal: not a git repository (or any of the parent directories): .git`.

An inline `uv run --project ../substrate python -` probe called each checker's
`main(["--prune"])` on copies under a temporary directory in `scripts/`.
Both prune calls and the probe exited `0`. Both copies stayed byte-identical,
with 40 complexity entries and 61 dead-code entries. Baseline diff is empty.

#### Rubber Duck Pass

- Result and ordering. The two real checks reported root and nested findings in
  sorted path order, then the nested finding alone, then neither finding.
- Vocabulary and payload. Finding identities, lines and wording remained stable.
  Git's failed exit and stderr appeared in a single discovery diagnostic.
- Timing and tone. The next invocation reflected each index or worktree change.
  Diagnostics use the same concise form as the existing tool diagnostics.
