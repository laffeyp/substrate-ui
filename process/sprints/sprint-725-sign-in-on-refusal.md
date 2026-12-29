# Sprint 725 — a CLI agent that refuses a turn for want of a sign-in opens the sign-in card

```yaml
---
id: 725
status: closed
phase: fault found 2026-12-29
pass_kind: functional
plan: none; the fault is stated here
---
```

## scope

A pane opens the inline sign-in card (`SignInTerminal`) only when picking a CLI driver and the driver's status command answers not signed in (`session_form.ts` `maybeOpenAuthPrompt`). On 2026-12-29 `cursor-agent status` printed "✓ Login successful! Logged in (unable to fetch user details)" and exited 0, while every turn failed with "Error: Authentication required. Please run 'agent login' first, or set CURSOR_API_KEY environment variable." The pane showed `! model_error` and returned the turn; no card was offered.

The agent's refusal of a turn is the surest evidence that it is not signed in. When a turn ends (a Park) whose detail is a sign-in refusal from the pane's CLI driver, the pane opens the same sign-in card. The record stream does not mark envelopes live or replayed, so the decision is taken on the latest turn end of each drawn batch: `projectPark` notes a refusal and any later turn end clears it; after the batch is drawn, a refusal still standing opens the card once, unless the pane is view-only. A session reopened with a refused last turn is offered the card too, which is right: its next turn would be refused.

A sign-in refusal is recognised only from text the CLIs are known to print: cursor-agent's "Authentication required" with its `agent login` instruction (seen 2026-12-29), and "Not logged in", which `backend/drivers/login.py` already reads for codex and cursor-agent.

Verifiable property: with a stand-in `cursor-agent` whose `status` says logged in and whose turns are refused, sending a message in a cursor-agent pane draws the sign-in card after the `model_error` row, and the record holds `CLI_LOGIN_PROMPTED` with `because=refused`.

## prerequisites

- 724 (closed).

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` tail.
- `src/renderer/controller/run_record/session_form.ts`, `src/renderer/controller/record_view/turn_rows.ts` (`projectPark`), `record_view.ts`, `src/renderer/controller/stream_fold.ts`, `run_controller.ts`; `src/renderer/views/transcript/SignInTerminal.tsx`, `TranscriptRow.tsx`.
- `backend/drivers/login.py`, `topologies/session/model_drivers/cli_catalog.py` (`CURSOR_AGENT`).
- `harness/shakeout/cli_login_signals.ts`, `harness/shakeout/signin_load.ts`, `harness/library/scripted_cli_fixture.ts`, `tests/fixtures/fake_cli.py`, `harness/gate_index.ts`.
- Design canon: the card is the existing `SignInTerminal`; nothing new is drawn (hard rule 8).

## signal contract

### Emits

- `CLI_LOGIN_PROMPTED` {pane_id, driver, because}: `because` is `status_check` when the picker's status check answered not signed in, `refused` when a turn was refused for want of a sign-in. Vocabulary 0.89 (P-0.89-LOGIN-PROMPTED-BECAUSE, PAYLOAD_FIELD_PROPOSED).

### Invariants

- One `CLI_LOGIN_PROMPTED` per refusal that stands at the end of a drawn batch; none for a refusal a later turn end supersedes; none in a view-only pane.
- No tag outside the vocabulary; no status compared as a bare string.

## artifact contract

### Files created or modified

- `src/renderer/controller/record_view/sign_in_refusal.ts` (new): whether a model error's text is a sign-in refusal.
- `src/renderer/controller/record_view/turn_rows.ts`, `record_view.ts`, `src/renderer/controller/stream_fold.ts`, `run_controller.ts`, `run_record/session_form.ts`.
- Vocabulary 0.89: `versions/0.89.json`, `current.json`, `proposals.json`, regenerated signal files.
- `harness/shakeout/cli_login_signals.ts` (the `because` field); `harness/shakeout/cli_login_on_refusal.ts` (new gate); `harness/gate_index.ts`.
- Unit specs for the refusal text and for the batch rule.

### Command exit codes

- `npx tsc --noEmit -p .`, `npm run lint`, `npm run -s signals`, the new and changed unit specs, `npx tsx harness/shakeout/cli_login_on_refusal.ts`, `npx tsx harness/shakeout/cli_login_signals.ts`: exit 0.

## observation contract

- UI driving: a stand-in `cursor-agent` first on the daemon's PATH (`SUBSTRATE_CLI_ADAPTERS=cursor-agent`, `SHELL=/usr/bin/true`): `status` prints "Logged in", `--list-models` prints nothing, `login` runs `tests/fixtures/fake_cli.py echo`, anything else prints cursor-agent's refusal and exits 1. Pick the sandbox and cursor-agent; send "hello".
- Expected rows: `! model_error: … Authentication required …`, then the sign-in card ("login inside substrate").
- Expected records (window-1.jsonl, pane 1, driver cursor-agent): `CLI_STATUS_CHECKED authed=true`, then `CLI_LOGIN_PROMPTED because=refused`, exactly once.
- Red before the change: the card never draws.

## done criteria

A CLI agent that refuses a turn because it is not signed in offers its sign-in in the pane, whatever its status command said.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers the sign-in path, the fold and the gates it follows.
- [x] One field added through a proposal and a version bump.
- [x] Commands runnable.
- [x] Observation contract present, red before green.
- [ ] Two files or fewer: no. Seven source files and a gate carry one concept (open the existing card on a refusal); the batch rule spans the fold and the record view, and splitting it would leave a card that opens on replayed refusals.
