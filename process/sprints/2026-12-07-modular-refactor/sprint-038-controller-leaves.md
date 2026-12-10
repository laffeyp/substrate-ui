---
id: 38
status: pending
phase: 1
pass_kind: architecture
---

# Sprint 38 — the controller's comments, and its leaves in `web/vm/controller/`

## scope

`web/vm/session_controller.ts` (2,556 lines) gets its comments rewritten, then four leaf modules move out to `web/vm/controller/`:
- `empty_snapshot.ts`;
- `kind_disposition.ts`;
- `model_error.ts`;
- `wire.ts`, which holds every parse of a daemon answer.

These are batches D0 and D1 of the breakdown (plan section 3.2). `host.ts` waits for sprint 39, where the row folds first use it. Behaviour does not change.

## prerequisites

- chain A closed

## context_files

- `../sdd-kit-3/AGENTS.md`, this card, `~/.claude/skills/dellm/SKILL.md` (for commit 1)
- `web/vm/session_controller.ts` (all of it), `.dependency-cruiser.cjs`, `web/reveal/__tests__/model_error.spec.ts`

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`; Python tools run through `uv run --project ../substrate`. The shell is zsh. Run every command in the foreground.

## the commits, in this order

1. **Comments.** Rewrite the file's comments. Each comment states what the code beside it does, or a constraint the code cannot show, in the present tense. Remove sprint, card, stage and kernel-card numbers, dates, what the code used to do, and who decided it: 117 comment lines cite one today. Apply the dellm passes. Change no code. Commit: `web/vm/session_controller.ts: comments state what the code does`.
2. **`web/vm/controller/empty_snapshot.ts`:** `EMPTY_SNAPSHOT` (line 203). Commit: `web/vm/controller/empty_snapshot.ts: the empty snapshot, from the controller`.
3. **`web/vm/controller/kind_disposition.ts`:** `KIND_DISPOSITION`, `KIND_DISPOSITION_BY_VALUE`, `LEGACY_PARK_REASONS`, `LEGACY_SESSION_END_REASONS` (lines 65–120). Commit: `web/vm/controller/kind_disposition.ts: each envelope kind drawn or hidden, from the controller`.
4. **`web/vm/controller/model_error.ts`:** `summariseModelError` (line 2445). `model_error.spec.ts` imports it from here. Commit: `web/vm/controller/model_error.ts: a model failure's display text, from the controller`.
5. **`web/vm/controller/wire.ts`:** what the controller reads from the daemon's answers. Move these unchanged:
   - the answer types `OpenSessionAck`, `ModelsRoster`, `SessionBuckets`, `RawSession`, `RecentWorkspaceRow`, `RawBundleRow`;
   - `rowFrom`, `isRecord`, and the assay parsers (`assayRowFrom`, `assayArmFrom`, `assayReportFrom` and their helpers, lines 2482–2556).

   Then two parses become functions here:
   - `rosterFrom(data: ModelsRoster)`: `loadDriverRoster`'s lines from `rawModels` to `reasoningLevels`, returning `{ roster, defaultDriver, driverGroups, cliLoginSupported, cliVersions, reasoningLevels }`. `loadDriverRoster` keeps its fetch, its refusal, its `this.cliLoginSupported` assignment, its `patch` and its `emit`.
   - `loadTopologyGraph`'s parse of the graph, the same way: the method keeps its fetch, its refusal and its `patch`.

   Commit: `web/vm/controller/wire.ts: the daemon's answers parsed, from the controller`.
6. **The rule.** `.dependency-cruiser.cjs` gains a forbidden rule: nothing under `web/vm/controller/` imports `web/vm/session_controller.ts`. Commit: `.dependency-cruiser.cjs: the controller's modules never import the controller`.

## the rules

- Commits 2 to 5 move code unchanged, with its comments. The only new text is each module's one-line header comment and, in commit 5, the two function signatures and their return lines.
- Write no comments of your own in commits 2 to 6.
- Each new module imports nothing from `session_controller.ts`.
- If a check refuses a commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none new. `DRIVER_ROSTER_LOADED` keeps its payload, `{ count, default }`.

### Consumes

- none.

### Invariants

- The signal vocabulary is not modified.

## artifact contract

### Files created

- `web/vm/controller/empty_snapshot.ts`, `kind_disposition.ts`, `model_error.ts`, `wire.ts`

### Files modified

- `web/vm/session_controller.ts`, `.dependency-cruiser.cjs`, `web/reveal/__tests__/model_error.spec.ts`

### Content assertions

- Commit 1: `uv run --project ../substrate python scripts/check_code_unchanged.py HEAD~1` exits 0.
- After commit 1, no comment in the file names a sprint, card or date: `grep -cE '(//|\*).*([Ss]print [0-9]|card [0-9]|20[0-9]{2}-[0-9]{2}-[0-9]{2})' web/vm/session_controller.ts` prints 0.
- `grep -c "session_controller" web/vm/controller/*.ts` prints 0 for each file.

### Command exit codes

Before each commit, report each exit code and the last lines of its output:
- `npm run build`, `npm run cycles`, `npm run dup`, `UV_OFFLINE=1 uv run --project ../substrate python scripts/check_dead_code.py` return 0.
- `npm run test:unit` and `npx tsx harness/vm_smoke.ts` return 0.

## observation contract

### UI driving steps

- none: the unit specs drive the controller (`batch_fold`, `envelope_append`, `fold_cost_flat`, `model_error`, `assay_loads` among them), and `vm_smoke` drives it against a real daemon.

### Expected log substrings

- `test:unit` with no failing spec; `vm_smoke`'s pass line.

### Expected runtime signals

- `DRIVER_ROSTER_LOADED`, as `vm_smoke` reads it.

### Expected screenshot / visual state

- none.

## done criteria

The six commits are pushed, the checks above return 0, and no background process is left running.

## notes

- You are the builder. Do not edit `BLACKBOARD.md`, `WORKING_AGREEMENT.md`, `KIT_DIARY.md` or anything under `process/`. Write no attribution line in any commit.
- Your final message is your report. It gives:
  - each commit's hash;
  - each command's exit code;
  - the file's line count before and after;
  - the comment lines before and after commit 1;
  - anything in this card you found wrong.

## self-review checklist

- [x] Scope bounded: one comment pass and four leaf modules.
- [x] Checks named: static, unit, `vm_smoke`, the comment check.
- [ ] Sprint sweet spot: six files. Logged when the sprint closes.
