# Sprint 738 — the context window each provider reports, recorded by the built app

```yaml
---
id: 738
status: pending
phase: context window
pass_kind: gate
plan: process/planning/2026-12-30-context-and-history/PLAN-2026-12-30-context-window-r1.md
---
```

## scope

The observation check of cards 735 to 737, as an end-to-end gate in the app's own harness. No product code changes.

- New gate `harness/shakeout/context_window_recorded.ts`, built the way `harness/shakeout/handoff_live.ts` is: `launchArgs({ roster: "live" })`, `electron.launch`, `waitForApp`, `daemonOf(win)`; each session opened with `POST /api/session` (`driver`, `workspace: scratchDir(...)`); the record read with `uv run --project <substrate> python -c` and `read_record`, as `handoff_live.ts` reads `SessionStarted`.
- Providers: every driver among `claude`, `codex`, `grok` that `/api/models` lists with a live tree, and the live roster's default Ollama model. A provider not installed is named in the output and skipped, as the live gates skip an absent model.
- For each session, the gate reads `SessionStarted.context_window`, `context_window_source` and `max_output_tokens`, and checks each against the provider, read by the gate itself at the time of the check, never typed:
  - claude: the number in the `**Tokens:** … / <n>` line of `claude -p --model <model>` given `/context` on standard input;
  - codex: the picked model's `max_context_window` from `codex debug models`;
  - grok: the picked model's `_meta.contextWindow` from `grok agent stdio` given the `initialize` and `session/new` requests in `topologies/session/model_drivers/cli_catalog.py` (`GROK.list_input`);
  - Ollama: the `*.context_length` in `POST /api/show`.
  - `max_output_tokens` equals `min(128000, floor(context_window / 2))`.
- If a session does not open, the gate fails with the daemon's answer. If a number differs, the gate fails naming the provider, both numbers and the session id.
- Registered in `harness/gate_index/window_gates.ts` beside `model_lists_in_picker`: `kind: "gate"`, `sets: ["electron"]`.

## prerequisites

- 735, 736, 737 (closed).

## context_files

- `../sdd-kit-3/AGENTS.md`; this plan; `harness/shakeout/handoff_live.ts`, `harness/shakeout/model_lists_in_picker.ts`, `harness/gate_index/window_gates.ts`; `harness/library/launch.ts`, `window_reading.ts`, `daemon_client.ts`, `scratch_folders.ts`; `topologies/session/model_drivers/cli_catalog.py`, `context_window.py`.

## tests

- The gate itself. Shown red first: run it against the commit before card 735 (`git worktree add` of `5c0c1669` in the scratchpad, built as the harness builds the app), where Claude records 100,000; it must fail naming claude. Then green on HEAD.

## observation contract

- `npx tsx harness/shakeout/context_window_recorded.ts` on HEAD prints one line per provider with the recorded and the provider's numbers, and exits 0.

## builder rules

- Read `../sdd-kit-3/AGENTS.md` in full first, then this card, then every file in `context_files` whole.
- Follow the existing gates' form exactly; add no new harness library unless a needed helper exists nowhere in `harness/library/`.
- No model name, window or number typed in the gate except the rule's 128000.
- Run only the gate (red, then green), `npx tsc --noEmit -p .`, and `uvx pre-commit run --files <changed files>`. Never the whole suite.
- Do not use `git stash`. Commit nothing and push nothing; do not write to BLACKBOARD.md. Report each file changed, each command with its exit code and output tail (red run included), and anything the card left undecided.

## done criteria

The built app records, for every installed provider, the context window its provider reports.
