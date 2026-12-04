# SIGNAL_REPORT — Sprint 609

Logs: `runs/packaged/sprint-609-20261203-213951/` (git-ignored), `01`-`05` plus `complexity-before.json`, each `.log` ending `exit=<n>`.

## 1. Observed

### scope_confirmation

> ESLint's core `complexity` rule is on at 10 as `"error"` for `web/**/*.ts` and `web/**/*.tsx`; the 125 functions over 10 today are in `eslint-suppressions.json`; a new one fails `npm run lint`, which the commit hook and CI run. No source file under `web/` changed. No commit (the plant commit failed), no push, no BLACKBOARD edit.

### work_performed

- Read `eslint.config.mjs` in full, the `lint` script (`eslint web/`), the `eslint` hook, the plan's Wave C and the source document's McCabe passage.
- Counted violations before suppressing (log `01`): 125, all `complexity`.
- Added `complexity: ["error", 10]` with a comment (reason for 10; suppressions file is the baseline) to `eslint.config.mjs`; the two existing rules are untouched.
- Wrote `eslint-suppressions.json` with `npx eslint web/ --suppress-rule complexity`.
- Planted a function at complexity 12 in `web/vm/kinds.ts`, committed it (refused), reverted.

### signal_trace

None. Lint configuration only.

### signal_trace_tags

None.

## 2. Expected

> `Emits` is empty; none expected, none fired.

## 3. Delta

### Sources (Verify first), ESLint 10.11.0 (`package-lock.json`; `require("eslint/package.json").version` prints 10.11.0), docs read at tag `v10.11.0` and identical to `main`

- https://github.com/eslint/eslint/blob/v10.11.0/docs/src/rules/complexity.md: "it will warn when the cyclomatic complexity crosses the configured threshold (default is `20`)"; options "`max` (default: `20`)" and "`variant`: `classic` | `modified` (default: `classic`) ... Classic McCabe cyclomatic complexity"; the array form `["error", N]` is the documented shorthand (the examples use `"complexity": ["error", 2]`). The rule counts: `if`/`else if`, loops, `case`, `catch`, ternary, `&&`, `||`, `??`, logical assignment, default parameters and destructuring defaults, optional chaining (each optional property is a branch); class field initializers and static blocks are separate implicit functions.
- https://github.com/eslint/eslint/blob/v10.11.0/docs/src/use/suppressions.md: "Only rules configured as `"error"` are suppressed"; `--suppress-rule <rule>` writes `eslint-suppressions.json` "in the root of the project"; the file is committed; "suppressions are matched by file path"; after a violation is fixed ESLint "exits with a non-zero exit code and an error is reported about unused suppressions", and `--prune-suppressions` removes them; `--pass-on-unpruned-suppressions` ignores them.
- https://github.com/eslint/eslint/blob/v10.11.0/docs/src/use/command-line-interface.md: `--suppress-all`, `--suppress-rule [String]`, `--suppressions-location` (default `eslint-suppressions.json` in the directory where the command runs), `--prune-suppressions`, `--pass-on-unpruned-suppressions`.
- McCabe's limit of 10: the source document (`RESEARCH-2026-12-03-standard-analysis-tooling.md` line 45) quotes NIST SP 500-235 through secondary sources and notes the PDF's own wording was not checked. Not re-verified here.

### Findings

- Before: `npx eslint web/ --rule '{"complexity": ["error", 10]}' -f json -o .../complexity-before.json` exits 1; 125 messages, all `complexity`, none from another rule.
- After: `eslint-suppressions.json` parses as JSON; names one rule (`complexity`); 50 files; total suppressed count 125, equal to the before count. The file records a count per file per rule (for example `"web/app/ActivityLine.tsx": {"complexity": {"count": 1}}`), not a function name, so a new over-limit function in a file whose count is used up fails, and so does a fixed one whose count is left unpruned.
- Plant: the planted function has 11 `if` statements, so ESLint counts 12.

### Suppressed: 125. Five highest (ESLint's own output, line numbers as of the before run)

| Rank | File | Function | Complexity |
| --- | --- | --- | --- |
| 1 | `web/vm/session_controller.ts:1835` | `envelopeToRows` (method) | 172 |
| 2 | `web/app/keymap.ts:78` | `windowKey` | 106 |
| 3 | `web/reveal/transcript/ToolCard.tsx:51` | arrow function (unnamed) | 97 |
| 4 | `web/app/App.tsx:801` | `onKey` (method) | 79 |
| 5 | `web/app/state/input_bar.ts:143` | `barKey` | 55 |

### Results

| Command | Exit | Log |
| --- | --- | --- |
| `npx eslint web/ --rule '{"complexity": ["error", 10]}' -f json -o .../complexity-before.json` | 1 (125 violations) | 01 |
| `npx eslint web/ --suppress-rule complexity` | 0 | 02 |
| `npm run lint` | 0 | 03 |
| Plant: 11-`if` function appended to `web/vm/kinds.ts`; `git add` it with `eslint.config.mjs` and `eslint-suppressions.json`; `git commit -m plant` | 1: `eslint....Failed`, `- hook id: eslint`, `54:8  error  Function 'zzPlantComplexity' has a complexity of 12. Maximum allowed is 10  complexity`, `[pre-commit] BLOCKED` | 04 |
| `uvx pre-commit@4.7.0 run --all-files` | 0, nine ids Passed | 05 |

Plant handling: pre-commit stashes unstaged changes while it runs, so the new config and the untracked-to-be suppressions file were staged beside the plant (otherwise the hook would lint with the old config). Afterwards `git reset -q HEAD` on the three paths and `git checkout -- web/vm/kinds.ts`: `git diff web/vm/kinds.ts` is empty, `git diff --cached` is empty, `git log -1` unchanged. `eslint.config.mjs` and `eslint-suppressions.json` remain as the card's changes.

### dual_contract_self_grade

**signal contract:** `Emits` empty; pass.

**artifact contract:** `eslint.config.mjs` has `complexity: ["error", 10]` [pass]; `eslint-suppressions.json` parses and names only `complexity` [pass]; before count recorded (125) [pass]; `npm run lint` 0 [pass]; plant refused with `complexity` in the `eslint` hook [pass]; `run --all-files` 0 [pass]; this report with the count and five highest [pass].

**overall:** pass.

### blackboard_append

Not written (forbidden by the brief). Entry for the Supervisor:

```
- **2026-12-03 agent-resolved** — TypeScript complexity limit and its baseline. Decision: ESLint core `complexity` at ["error", 10] over web/; 125 existing violations (50 files) baselined in eslint-suppressions.json with --suppress-rule complexity; unused suppressions fail lint until pruned. Grounds: project — plan r2 C1a; SDD — addendum B4 (plant shown refused); practice — ESLint v10.11.0 rule and Bulk Suppressions docs. Revisit if: the refactor moves code (carry entries by path), or the limit is raised toward 15.
```

## 4. Hypothesis

### rubber_duck_observations

No signals; the narration is the command record: 125 over-limit functions counted, all baselined, lint green, the planted 12 refused by the hook. Observations: (1) the baseline is per-file counts, not per-function, so in a file with N suppressed functions, swapping one over-limit function for a worse one at the same count is not caught; ESLint offers nothing finer, `recorded`; (2) the staged-plant method needs the config staged because pre-commit stashes unstaged edits, a trap for any later card that plants against a modified config.

### status_and_blockers

`status: complete`

### artifact_payloads

Created: `eslint-suppressions.json` (125 counts, 50 files), this report. Modified: `eslint.config.mjs` (the `complexity` rule and its comment). Contents are in the working tree.
