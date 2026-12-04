# SIGNAL_REPORT — Sprint 613 (a reason on every ESLint disable comment)

Logs: `runs/packaged/sprint-613-<stamp>/` (files `01` to `07`; the stamp is in the directory name).

## 1. Observed

### scope_confirmation

A local hook `eslint-directive-reasons` fails when an `eslint-disable`, `-line` or `-next-line` comment under `web/`, `harness/` or `electron/` (minus `harness/fixtures/`, `web/dist/`, `node_modules/`) has no ` -- <text>` on the same line; the four existing directives each got a reason, the generated file's through `scripts/gen_kinds.py`.

### work_performed

- Docs read: ESLint "Configure Rules", Comment descriptions (https://eslint.org/docs/latest/use/configure/rules): "The description must come after the configuration and needs to be separated from the configuration by two or more consecutive - characters." Example: `// eslint-disable-next-line no-console -- Here's a description about why this configuration is necessary.` Two or more dashes qualify, so the hook accepts `-{2,}` between whitespace and text.
- `.pre-commit-config.yaml`: new local hook after `eslint`, `language: unsupported`, `pass_filenames: false`, shape taken from `../substrate/.githooks/pre-commit` lines 16 to 25 (grep, print offending lines, fail). It greps `web harness electron` for `(//|/[*])[[:space:]]*eslint-disable` in `.ts .tsx .mts .js .mjs .cjs`, drops `harness/fixtures/` and `web/dist/`, then drops lines holding `[[:space:]]-{2,}[[:space:]]+[^[:space:]]`. The `eslint` hook's description and the header comment said `web/`; both now say `web/ and harness/` (left stale by sprint 612).
- `scripts/gen_kinds.py` line 117 gives the directive its reason; `gen_kinds.py` regenerated `web/vm/envelope_kinds.gen.ts`; the other three `*.gen.ts` files are byte-identical (`git status` lists only `envelope_kinds.gen.ts`).
- Reasons added to `harness/shakeout/editor_follow.ts:31`, `editor_inspector.ts:60` and `:86`, written from the code around each (below). Comments only.

### signal_trace

None emitted (card: Emits none).

### signal_trace_tags

None.

## 2. Expected

No signals declared; none expected.

## 3. Delta

### dual_contract_self_grade

**signal contract:** none declared. pass.

**artifact contract:**

| directive | reason | what it rests on |
|---|---|---|
| `web/vm/envelope_kinds.gen.ts:7` `no-restricted-syntax` | this file defines the kind strings the rule bans; EnvelopeKind.* cannot name itself | the rule bans a `Literal` whose value is any generated kind (`eslint.config.mjs`, built from this file); this file is where each kind string appears as a literal, once |
| `harness/shakeout/editor_follow.ts:31` `no-explicit-any` on `Env.payload` | payload shape differs per envelope kind (ToolCall tool and args, ToolResult call_id and ok); each read below coerces with String() or Number() | lines 135 to 160 read `payload.call_id`, `payload.tool`, `payload.args?.[0]`, `payload.ok` through `String()`/`Number()` |
| `harness/shakeout/editor_inspector.ts:60` `no-explicit-any` on `call()`'s `data` | data is the parsed JSON body of several endpoints (session, file read, file write), each with different fields; callers read the field they need and coerce it with String() or an `as` cast | lines 114, 121 to 126, 140 to 141, 162 read `.data.driver`, `.text`, `.sha256`, `.seq`, `.record` of three different endpoints |
| `harness/shakeout/editor_inspector.ts:86` `no-explicit-any` on `Env.payload` | payload shape differs per envelope kind (ToolCall args, ToolResult ok and output, FileWritten path); each read below coerces with String() or Number() | lines 166 to 174 read `payload.call_id`, `.tool`, `.args`, `.ok`, `.output`, `.path` |

- Every `eslint-disable` comment in the three directories outside the excluded paths has ` -- <text>` (the grep listing after the change shows exactly these four, each with a reason). pass.
- Only comments changed: `git diff` on the `harness/` files adds text after the existing directives; `git diff` on `web/vm/envelope_kinds.gen.ts` is one line. pass.

**command exit codes:**

| step | log | exit |
|---|---|---|
| `gen_kinds.py` then `gen_kinds.py --check` | `01-gen-kinds.log` | 0, 0 |
| hook on the tree: `uvx pre-commit@4.7.0 run eslint-directive-reasons --all-files` | `02-hook-tree.log` | 0, `Passed` |
| `npm run lint` | `03-lint.log` | 0, real 6.98 s |
| plant `// eslint-disable-next-line id-length` above `const z = 1;` in `web/vm/kinds.ts`, `git commit -m plant` | `04-plant-noreason.log` | 1 |
| same comment with `-- plant`, `uvx pre-commit@4.7.0 run eslint-directive-reasons --files web/vm/kinds.ts` | `05-plant-with-reason.log` | 0 |
| `uvx pre-commit@4.7.0 run --all-files` | `06-precommit-all.log` | 0, eleven hooks Passed |
| `pytest tests/test_envelope_kinds_generated_096.py` (the generated-file staleness test) | `07-pytest-gen.log` | 0, 5 passed |

Plant refusal lines: `eslint-directive-reasons.................................................Failed`, then `web/vm/kinds.ts:54:// eslint-disable-next-line id-length` and `eslint-directive-reasons: the comments above carry no reason; add -- <why the rule does not apply here>`; with the reason the hook prints `eslint-directive-reasons.................................................Passed`. In the refused commit the `eslint` hook also failed on the planted `const z` itself, independent of the reason hook. `web/vm/kinds.ts` restored; `git diff` on it is empty.

**overall:** pass.

### blackboard_append

Not written (reserved to the Supervisor).

## 4. Hypothesis

### rubber_duck_observations

- The hook demands the reason on the directive's own line. ESLint also accepts a multi-line block comment with `--` at a line end and the text below; the hook refuses that form, since the card's assertion is ` -- ` followed by text.
- The hook matches `//` or `/*` followed only by whitespace, then `eslint-disable`; prose that merely mentions the word mid-comment does not match. In this tree the match set equals the four directives.
- The card said the generator writes the header comment lines; the directive is line 117 of `render()`, one line, as described.

### status_and_blockers

status: complete

### artifact_payloads

Changed files: `.pre-commit-config.yaml`, `scripts/gen_kinds.py`, `web/vm/envelope_kinds.gen.ts`, `harness/shakeout/editor_follow.ts`, `harness/shakeout/editor_inspector.ts`, this report. Diffs are in the working tree.
