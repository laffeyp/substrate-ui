---
id: 3
card: test harness 1 T21
status: closed
pass_kind: tooling
---

# Sprint 3 — the gate index and the runner

## scope

Today the gate sets live as long `&&` chains in `package.json` (`gates:electron` is about 150 commands). This sprint puts every gate, flow and measurement in one index, and runs the sets from it:

- `harness/gate_index.ts`: every gate, flow and measurement at today's path, the sets it belongs to, and a `known_failing` set;
- `harness/run_gates.ts`: runs a set from the index, in the index's order, and reports;
- `harness/library/gate_runner.ts`: `runGate(name, body)`, the skeleton later cards put in each gate;
- `scripts/check_gate_index.py`: every gate file has an index entry, and every entry's file exists.

`gates:electron` and `gates:scroll` then call the runner. They run the same files in the same order as today. This is card T21 of `process/planning/2026-12-10-master-refactor/layers/PLAN-2026-12-10-master-refactor-test-harness-part-1.md`. One part of that card waits: indexing the Node harnesses case by case (`harness/file_service_parity.ts`) is added by the card that first needs it, hosts and workspace H-13 in stage 7.

## context_files

- `../sdd-kit-3/AGENTS.md`, this card
- `package.json`: the `scripts` object, all of it
- `harness/shakeout/run.ts` and `harness/shakeout/editor_undo.ts`, all of each (a flow runner and a gate, for their shape)

## where to work

The worktree `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/substrate-ui`, branch `modular-refactor`. The shell is zsh. Run every command in the foreground. Stage files by name. Commit and push after each commit.

## the commits, in this order

1. **`harness/gate_index.ts`.** Export a typed array of entries, each `{ name, path, kind, sets, env? }`:
   - `kind` is `gate`, `flow`, `measurement` or `node` (a Node script that tests product modules in process, such as `harness/pool_lanes.ts`);
   - `sets` names the `package.json` sets the file runs in today: `electron` (each command of `gates:electron`, in order), `scroll` (`gates:scroll`), and one set per `gate:<name>` script, named `<name>`;
   - `env` holds the variables a command sets before it today (for example `SHAKEOUT_AXIS=C SHAKEOUT_RUNS=1` before `run.ts`).

   Build it from today's `package.json` and `git ls-files harness`: every `.ts` file directly under `harness/shakeout/` or `harness/` that a script runs, or that has a top-level `main()` and is not under `lib/`, `fixtures/` or `.scratch/`, gets one entry. Export `knownFailing: { gate: string; expiry: string }[]`, empty today. Commit: `harness/gate_index.ts: every gate, flow and measurement, and the sets they run in`.
2. **`harness/library/gate_runner.ts`.** Export `runGate(name: string, body: () => Promise<void>): Promise<void>`. It runs `body`, prints `<name> ok` and exits 0 when it resolves, and prints `<name> FAIL: <message>` and exits 1 when it throws. No gate uses it yet. Commit: `harness/library/gate_runner.ts: one gate's run, pass line and exit code`.
3. **`harness/run_gates.ts`.** `npx tsx harness/run_gates.ts --set <set>` runs each entry of the set in index order, as `npx tsx <path>` with its `env`, one at a time, and stops at the first failure, as the `&&` chain does today. `--list` prints the paths in order and runs nothing. An entry named in `knownFailing` runs too and is reported apart: if it fails, the set goes on; if it passes, the set fails, naming the entry and its expiry card. Commit: `harness/run_gates.ts: a set of gates run from the index`.
4. **`scripts/check_gate_index.py`.** Lists files with `git ls-files harness`. It fails when a `.ts` file that qualifies under commit 1's rule has no entry, or when an entry's path is not tracked. It prints `<N> entries, <M> files without an entry, <K> entries without a file`. Commit: `scripts/check_gate_index.py: the gate index and the tracked gate files agree`.
5. **`package.json`.** `gates:electron` becomes `npx tsx harness/run_gates.ts --set electron`, and `gates:scroll` becomes `npx tsx harness/run_gates.ts --set scroll`. Other scripts stay. Commit: `package.json: the gate sets run from the index`.

## the rules

- Write no comments of your own. Each new file has its two SPDX lines and a one-line header stating what it holds.
- No gate file changes in this sprint.
- Lines under 100 columns in the new files; `npm run lint`, `npm run build`, `npm run cycles` and `uv run --project ../substrate ruff check scripts` pass. A new import of a product module from harness code goes into `harness/library/product_imports.json` in the same commit; none should be needed.
- If a check refuses a commit, fix the cause. If the harness denies a command, stop and report it.

## signal contract

### Emits

- none. Tooling; no vocabulary tag.

### Consumes

- none.

### Invariants

- The vocabulary is not modified.

## artifact contract

### Files created or modified

- `harness/gate_index.ts`, `harness/library/gate_runner.ts`, `harness/run_gates.ts`, `scripts/check_gate_index.py` (new)
- `package.json`

### Content assertions

- `check_gate_index.py` calls `git ls-files`.
- `knownFailing` is exported and empty.

### Command exit codes

Run from `substrate-ui/`. Save the `--list` outputs and the old chain's file list to the session scratchpad for the comparison; commit neither.

| Command | Exit | Output |
|---|---|---|
| `python3 scripts/check_gate_index.py` | 0 | `0 files without an entry, 0 entries without a file` |
| `npx tsx harness/run_gates.ts --set electron --list` | 0 | the same paths, in the same order, as the commands of `gates:electron` in `package.json` at commit `53c7e2ff` (`git show 53c7e2ff:package.json`) |
| `npx tsx harness/run_gates.ts --set scroll --list` | 0 | `harness/shakeout/transcript_follow.ts` |
| `npm run lint`, `npm run build`, `npm run cycles` | 0 | |
| A scratch `knownFailing` entry for a gate that passes (for example `transcript_follow`), `npx tsx harness/run_gates.ts --set scroll`, then reverted uncommitted | 1 | names the entry and its expiry card |

Running the full `gates:electron` set is not required here; its file list must match.

## signal report

In your final message: each commit's hash; each command's exit code and output; the number of index entries by kind; any file you could not classify, and why.

## close

Closed 2026-12-10 by the supervisor. Commits `0d8fc986`, `ecbe79d4`, `363d1c3d`, `2862f424`, `83be32b9`. Re-run by the supervisor: `check_gate_index.py` prints `223 entries, 0 files without an entry, 0 entries without a file`; `run_gates.ts --set electron --list` gives the 169 files of the old `gates:electron` chain (its `npm run gate:*` calls expanded) in the same order; lint, build and cycles exit 0. Index: 185 gates, 17 flows, 12 measurements, 9 Node harnesses. Beyond the card, accepted: a file the old chain ran under several environments has one entry per environment; `gates:lifecycle` and `gates:tasks` have sets; `knip.jsonc` takes `harness/*.ts` and `harness/shakeout/*.ts` as entries, so a top-level harness file that nothing runs is no longer reported dead (the gate index check covers it, since every such file must have an entry); `scripts/dead_code_baseline.json` holds the macOS tools `footprint`, `sample` and `screencapture`. Signal contract: no tag, as declared.
