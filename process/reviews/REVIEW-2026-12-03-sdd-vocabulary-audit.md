# Audit of substrate-ui's SDD vocabulary and its use

2026-12-03. Subject: the window, main and server vocabulary (`web/vm/signals/versions/current.json`, v0.76, 167 tags), its proposals and rationales, the code that emits it, the checker and gates that read it, and the SDD practice around it. Measured against `../sdd-kit-3/` (read in full for this audit: `AGENTS.md`, the four foundations, `grammar/`, `TECHNIQUES.md`, `ADDENDUMS.md`, the templates, `lib/sdd.py`). The code facts come from the full read in `process/planning/2026-12-02-substrate-ui-refactor/NOTES-2026-12-02-code-reading.md`, and the counts from a census script run over `web/`, `electron/`, `server.py`, `harness/` and `tests/` on 2026-12-03.

## Answer

**Is it enough?** For what a person does in the window, yes. The picker, the panes, the transcript's draw and scroll, and every editor action have tags with typed payloads and a view-side pair. For three things the app does, no.

- **The server's work after it accepts a request.** Only create, accept and refuse are tagged. Turn end, interrupt, session end, delete, settings change, topology run start, the CLI sign-in terminal, MCP calls and model discovery write nothing. The record stream's open and close write nothing either, though the workspace watch's do.
- **Time.** The trace holds three durations in all.
- **What meta's lenses and the settings draw.** Neither has a view-side tag.

The November stalls were diagnosed with process samples, socket censuses and the `measure_window.ts` instruments because the trace could not say where the time went.

**Is it used correctly?**

- **The founding act was done properly.** Version 0.7 walked all eleven layers, built the dual-contract audit table and signed off.
- **Layers 4 to 8 have not kept up since.** Invariants name retired tags, the operator list misses 22 live tags, and the evidence rules describe enforcement that does not exist.
- **The server's payloads are untyped.** One `TURN_ACCEPTED` emit leaves out a required field, and nothing caught it.
- **Sixteen closed sets are typed as free strings.**
- **Two tags' meanings changed when the code around them changed, with no proposal.**
- **The Rubber Duck Pass is missing from most recent sprint closes.**

## What the vocabulary does well

These are the parts the refactor and later vocabulary work should keep:

- **The 0.7 founding.** `0.7-rationale.md` walks Steps 0 to 12 of `grammar/BOOTSTRAP.md`. It has 25 entities, of which 9 are kernel entities joined by key. Each layer has its self-review. The dual-contract audit table has a row for each of the 87 tags then live and written reasons for the accepted gaps. The sign-off records 55 ratified proposals.
- **Validation in TypeScript at compile time.** `gen_signals.py` generates the vocabulary into `web/vm/signals.gen.ts`, `electron/signals.gen.ts` and `signals_gen.py`, and `tests/test_signals_generated.py` fails when they are stale. The window's `emit` and main's `mainRecord` take only `Signal` and that tag's `SignalPayloads`, so a wrong tag, field or enum value fails `tsc`. That is commitment 2 (schema at the speaker's mouth) enforced by the compiler rather than at run time.
- **The parity linter.** `check-vocabulary-parity.ts`, run by `npm run signals` and the pre-commit hook, checks both directions: every emitted tag is in the vocabulary, and every live tag is emitted or listed in `unemitted.json`. That list is empty. The census confirms it: every live tag has at least one `Signal.X` emit site.
- **The proposal ledger and the rationales.** There are 164 typed proposals, every one with a source, a layer, a rationale and a ratification stamp. Two are open, each with its reason. Each of the 76 versions has a rationale document. Retired tags are kept with `deprecated_at` and `replaced_by`, as `TECHNIQUES.md` #45 asks.
- **The runtime checker.** `electron/invariants.ts` runs over every record of every launch, and `harness/shakeout/lib/electron.ts` fails a gate on any `INVARIANT_BROKEN`. It is foundation 03's Monitoring Agent in code.
- **The privacy rule and its record context.** E1 is checked by greps in the gates. The record context (`boot_id`, `process`, `proc_seq`, `wall`, `window_id`, `pane_id`, P-0.7-CONTEXT) orders three processes' records without trusting wall clocks.

## What it does not cover

### The server after it accepts a request

The server has 21 tags. Its cross-process pairs (S7 to S9) cover session creation, turn acceptance and refusals. The following work happens in `server.py` and writes no record:

| Work | Where | What the trace cannot say |
|---|---|---|
| A turn ends | `_session_turn` returns after `turn_sync` (4999) | How long the turn ran on the server, and how it ended. `TURN_ACCEPTED` has no closing pair |
| A turn is interrupted | `_session_interrupt` (5650–5763) reports `interrupted`, `landed`, `producer` | Whether the server's interrupt landed and when. `TURN_INTERRUPTED` is the window's view of the response only. The Escape stalls reviewed on 2026-11-18 were this path |
| A session ends | `_session_end` | Nothing server-side. `SESSION_END_REQUESTED` and `SESSION_ENDED_LOCAL` are the window's |
| A session is deleted | `_session_delete` | Nothing on either side |
| A setting changes mid-session | `_session_patch`, 11 patchable fields | Which field changed. The kernel records `SessionChanged` for `driver`, `bundle`, `per_turn` and `date` only, so `/think`, `/tone` and `/guidance` leave no record on either side apart from `SLASH_ROUTED{cmd}` (the sprint-553 deferral) |
| A turn waits in the queue | `try_enqueue_turn` before the turn lock | The queued state. `TURN_QUEUED` is the open gap the connection design names, and T6 breaks by design on every queued message |
| A topology run starts | `_topology_run` | Only `RUN_FAULTED` exists. A run that succeeds leaves no server record |
| The CLI sign-in terminal | `/api/cli/<name>/pty/*`, four routes | Nothing. `CLI_LOGIN_FINISHED` is the window's card closing |
| An MCP call from a CLI driver | `POST /api/session/<id>/mcp` | Nothing. `API_REFUSED` area `mcp` covers only refusals |
| Model discovery | `_agent_models`, three Ollama probes, CLI version probes | Whether Ollama answered and how long the probes took. The 2026-11-29 picker that showed only `deterministic` had no record |
| The record stream opens or closes | `_session_events` | Nothing, while `FILES_WATCH_OPENED` and `FILES_WATCH_CLOSED` cover the watch stream. The stream that never ended on a caught-up cursor (connection research round 2, § 6.2) could not be seen in the trace |
| The shutdown sweep | `_shutdown_all_sessions` returns 7 buckets | `SERVER_STOPPED` carries `ended`, `skipped` and `failed`. `busy`, `deferred`, `background_stopped` and the split between `skipped_fresh` and `skipped_ended` are lost |

### The window's data loads and their failures

Each roster and catalogue load emits a `*_LOADED` summary on success: `DRIVER_ROSTER_LOADED`, `BUNDLE_ROSTER_LOADED`, `WORKSPACES_LOADED`, `SESSIONS_LOADED`, `TOPOLOGY_LOADED`, `ASSAYS_LOADED`. A failed load writes nothing. `loadDriverRoster` sets `lastError` and returns (`session_controller.ts` 383). A network failure therefore leaves no record anywhere, and an HTTP error leaves only the server's `API_REFUSED`. Four loads have no tag at all:

- the language view (`/language`, the 128-second read of the 2026-11-29 convoy);
- the tasks, runs and children pollers.

Foundation 03's Monitoring Agent reads expected against observed. Here it cannot see that an expected load never arrived.

### Time

Foundation 01 lists performance timelines as a signal type, and `TECHNIQUES.md` names frame budgets and streaming boundaries for UI and LLM projects. The vocabulary carries three durations: `SERVER_BOUND.ms`, `STORE_SCANNED.duration_ms` and `EDITOR_FILE_SHOWN.ms`. `STREAM_BATCH_FOLDED` has a count and no time. Neither request latency nor a long frame has a tag.

The window-productionizing work of 2026-11-18 to 2026-11-21 measured Long Animation Frames, input delay, heap and working sets with `harness/measure_window.ts` and `replay_memory.ts`, outside the trace. The connection research round 1 § 9 and round 2 § 7 record the same gap: "the queue was diagnosed from socket censuses, not from the record". Round 2 proposes `FETCH_ISSUED`/`FETCH_SETTLED` or a batched form; nothing has been ratified.

### The view side

- **Meta's lenses.** `P-0.7-OPEN-LENS-DRAWN` has been open since 2026-11-05. Meta's stream, structure, language, scene and i/o lenses draw nothing to the trace, while the stream lens and the language lens were the two heaviest renders in the stall research.
- **Settings.** There is no tag for any setting: look, scheme, tool view (`raw`, `cards`, `text`, `compact`), text size, keybinding. `web/app/state/settings.ts` holds no `Signal.` reference. A screenshot that changed because a setting changed cannot be told from one that changed because of a bug.

### Ontology since 0.7

The 0.7 ontology has 25 entities, and EditorView is the only one added since. The editor's 37 tags hang on that one entity, while the code holds groups, tabs, buffers, chips, a search and a file watch as separate things with their own lifecycles. Each needs its own join key if a reader is to follow one through the trace. `BOOTSTRAP.md` Step 1's self-review asks for this check ("agents under-extract more often than they over-extract"). The record host of the refactor sequence's stage 8 is a fourth process. `TRACE_OPENED.process`, `TRACE_LOST.process` and the record context's `process` are closed at `main | window | server`, so the host needs a proposal before its first emit.

## What is used incorrectly

### The server's payloads are untyped

`_Trace.emit(self, name: Signal, payload: dict[str, Any])` (`server.py` 587) types the tag and not the payload. `signals_gen.py` generates `StrEnum`s and no payload types. So none of the 26 server emit calls is checked against its tag's fields. One is wrong. The `/api/agent` path emits `TURN_ACCEPTED` with `session_id`, `turn_index` and `attachments` and leaves out `by_reference`, a required field since v0.51 (`server.py` 6448).

No test drives that path's trace, and the parity linter checks names, not dict keys. In TypeScript the same mistake fails `tsc`. The fix is the one the TypeScript side already has: `gen_signals.py` emits one `TypedDict` (or msgspec Struct) per tag, and `emit` is overloaded per tag so mypy checks each call.

### E1 is described and applied two ways

- **The stated enforcement is wrong.** E1's enforceability reads: "the emitter refuses fields named text, content, prompt, output, token, password, key_value". No emitter refuses anything. The parity linter checks that no declared field has one of those names (`check-vocabulary-parity.ts` 66, 180). That checks the vocabulary file, not what any emit sends.
- **Paths are in and out at once.**
  - The rule bans message, model, file, prompt, environment and credential content. It does not mention paths.
  - The editor and file tags omit paths and cite E1 for it ("No path in the trace (E1)" and similar, in 9 notes).
  - Seven tags carry absolute paths, which include the user's home folder name: `SESSION_OPEN_REQUESTED.workspace`, `PICKER_FOLDER_ARMED.workspace`, `PICKER_COMMITTED.workspace`, `STREAM_ATTACHED`, `STREAM_CLOSED` and `STREAM_RECONNECTING`.`record_root`, and `CHILD_RECORD_ATTACH_REQUESTED.record_root`.

  One rule, two readings.
- **`detail` is unbounded server text.** `SESSION_OPEN_REFUSED.detail` and `TURN_REFUSED.detail` carry the server's error body verbatim (`session_controller.ts` 640, 894). The server's messages include the caller's input and paths: `workspace {workspace!r} is not creatable: {exc}` (4634), `the workspace {raw!r} does not exist` (5159), `no control endpoint {path!r}` (4433). Both field notes say "Layer 7 bounds it". Version 0.16 retired E2, the 200-character cut, along with the runtime checkers, and nothing bounds the field now.

The rule has to say which reading holds. Either paths are join keys, allowed and stated so in E1, or they are content. Separately, a refusal is better carried as a typed reason, as `failure_class` already half does, than as free server text.

### Layers 4 to 8 have drifted from Layer 1

The vocabulary is the contract (hard rule 2). On these layers it no longer describes the code:

- **T4** (the screen-equals-record rule, 1 s) is written over `STREAM_ENVELOPE_APPENDED` and `TRANSCRIPT_ROW_SKIPPED`. Both were retired in 0.76. The checker implements the per-pane watchdog of sprint 535 over `STREAM_BATCH_FOLDED.last_seq` and the drawn or skipped high-water mark, a rule that is written nowhere in the vocabulary.
- **S5** names `TRANSCRIPT_ROW_SKIPPED`, which is retired.
- **E3** names `SIGNAL_REJECTED`, retired in 0.16, and `FILE_SKIPPED`, which never existed.
- **S8** joins two rules in one statement. One clause says a pane's `TURN_SUBMITTED` names its last session. The other says a session's window `TURN_ACK`s never outnumber its server `TURN_ACCEPTED`s. The checker implements them as two rules under the one id (`invariants.ts` 73, 257, 375), so `INVARIANT_BROKEN{rule: "S8"}` does not say which broke. (`RESEARCH-2026-12-02-substrate-ui-design-review.md` first said the second clause was never proposed. That was wrong, and the review was corrected in place on 2026-12-03.)
- **The operators** (Layer 6) omit 22 live tags, among them the tags for the editor's groups, links, Markdown, bytes and search replace, six server file tags (`FILE_BYTES_READ`, `FILE_LINES_READ`, `FILES_FOUND`, `FILES_LISTED_ALL`, `FILES_SEARCHED`, `FILES_REPLACE_PREPARED`), `STORE_SCANNED`, `STREAM_BATCH_FOLDED` and `TRANSCRIPT_ROWS_SKIPPED`. They still list three retired tags. The 0.7 self-review rule, "no tag lacks an operator", stopped being checked after 0.7.
- **The report binding** (Layer 8) lists the retired `SIGNAL_REJECTED` under `notes` and as the `grammar_drift` source.
- **The one ambient tag**, `STREAM_BATCH_FOLDED`, has no cadence invariant. `BOOTSTRAP.md` Step 5 requires one for every ambient tag. Its rate is at most one per animation frame per pane, which is a rule the checker could hold.
- **The record of how the vocabulary changed.** `proposals.json` has no entry for 0.74's `P-0.74-WINDOW-FAULTED-AREA` or 0.75's `P-0.75-RENDERER-RECOVERY`, which their rationale documents name. `WORKING_AGREEMENT.md`'s registry row still points `current.json` at 0.65 with 157 tags.

The cause is one pattern. Each version from 0.8 on added its tags to Layer 1 and its fields to Layer 2. The rationale documents record those changes, but nothing checks the upper layers against Layer 1. The linter checks tags against emit sites, not invariants, operators and bindings against tags. One more check closes it: every tag name in Layers 4 to 8 is a live tag, and every live tag has an operator. That is the same kind of check as the parity linter's two directions.

### Closed sets typed as free strings

108 fields are typed `string`. Most are identifiers (session ids, driver names, paths) and should be. Sixteen name a closed set, and a typo or a new value passes `tsc` because the generated type is `string`:

| Field | Its closed set, and where it already lives |
|---|---|
| `SESSION_END_REQUESTED.reason` | `user_end`, `user_close` (the field note) |
| `SESSION_ENDED_LOCAL.reason`, `TURN_PARKED.park_reason` | The kernel's end and park reasons, in its session vocabulary |
| `SESSION_OPEN_REFUSED.failure_class`, `TURN_REFUSED.failure_class` | `network`, `http_error`, `json_parse` (`client.ts`), which the checker's S9 keys on by string |
| `CONTROLS_PICKED.length`, `CONTROLS_PICKED.tone` | `controls.gen.ts`, generated from the kernel |
| `TRANSCRIPT_ROW_DRAWN.kind` | `envelope_kinds.gen.ts` plus `local:note`, `local:help`, `local:auth` |
| `VIEW_CHANGED.from`, `VIEW_CHANGED.to` | `web/app/derive/open_view.ts` |
| `DIALOG_OPENED.dialog`, `DIALOG_CLOSED.dialog` | `Dialogs.tsx` |
| `MENU_COMMAND_SENT.command` | The menu's command list (five hand-kept copies; design review "Retyped closed sets") |
| `KEY_ROUTED.action` | `keymap.ts`'s `KeyAction` kinds |
| `SLASH_ROUTED.cmd` | The controller's slash table |
| `INVARIANT_BROKEN.rule` | The rule ids in Layers 4, 5 and 7 |
| `WINDOW_FAULTED.area` | The error-boundary area names |
| `TURN_INTERRUPTED.scope`, `SPEC_BUILT.status` | The server's interrupt scope and run status |

Separately, eleven enum value sets are repeated across fields: `API_REFUSED.area` and `SERVER_FAULTED.area` share 18 values, the renderer and child-process reasons share 8, and the process, binding, column, chip-kind, scope, dock and showing sets repeat in pairs. The cause is `gen_signals.py` reading each field's type from free text and generating one enum per tag and field. The design review's "The vocabulary's own type language" gives the replacement: named value types, declared once and referenced by fields.

### Meaning changed without a proposal

- **`TRANSCRIPT_ROW_DRAWN`.** The note says "a record entry of a session became a row on screen". It is emitted once per mount (`Row.tsx` 93–98). Since the transcript was windowed (sprint 529), a row that scrolls out and back in mounts again and writes again, so the tag now counts mounts. T4's watchdog reads the highest drawn seq and is unaffected. Any reader that counts rows is wrong. Either the note is revised by proposal to say "mounted", or the emit is limited to once per seq per pane.
- **`EDITOR_KEY_REFUSED.key`.** The field is "the named key combo". `editor_save.ts` 155–161 clicks the `menu-close-pane` item and asserts `EDITOR_KEY_REFUSED` with `Meta+w`, a key that was never pressed. The field names the accelerator, so a reader cannot tell a key from a menu click.
- **`API_REFUSED.cause`.** The field holds `function:line` in `server.py`. Every edit above a refusal changes the value, so causes do not compare across builds, and the server split in the refactor sequence changes all of them at once.

### Tag names outside the generated enum

- `App.tsx` 765–769 compares controller events as `ev.tag === "RUN_STARTED"`, `"RUN_FOCUS_REQUESTED"` and `"DELEGATE_CHILD_STARTED"`. The parity linter's `Signal.X` pattern cannot see these, and a rename would pass `tsc` and the linter while the panes stop opening.
- The harness names 146 tags by string literal, 593 times, and ESLint excludes `harness/**`. A renamed tag fails a presence check at run time, and turns an absence check (`no INVARIANT_BROKEN`, `no SESSION_ENDED`) into a pass that proves nothing.
- `harness/shakeout/cli_version_picker.ts` writes `SESSION_OPEN_REQUESTED`, `SESSION_OPEN_ACKED`, `TURN_SUBMITTED`, `STREAM_BATCH_FOLDED` and `TURN_PARKED` records into its own `emitted` list while it drives the HTTP API without a controller. These are observations the observer made up. Only the app's emitter should write tag names.
- `transcript_root_kept.ts` treats a `console.log` line (`transcript root mounted (terminal`) as its signal. Foundation 02's table separates signal from log for this reason.
- `invariants.spec.ts` and `scripts/read_trace.py` write tags and causal pairs as literals beside generated files that would give them the names.

### Notes used as change logs

Several notes carry their tag's version history: `EDITOR_DRAWN` (1,322 characters, most of them "v0.29 … v0.33 … v0.36 … v0.73"), `EDITOR_KEY_REFUSED`, `DIFF_READ`, `EDITOR_CHIP_ADDED`, `FILE_WRITTEN`. The kit's template defines a note as "what this tag means and when it fires"; the rationale documents already hold the history. A note that has to be read to its end to find the current meaning is the prose a vocabulary exists to replace.

### Stratum

`PICKER_COMMITTED` is a summary tag. It fires once per pane commit, at the same rate as the event tags around it, and E4 holds it to a summary's outcome rule only through `binding`. `BOOTSTRAP.md` Step 2 defines a summary as firing "once per boundary with aggregates". This is a small case. The larger stratum fact is the spread: 134 event, 18 incident, 11 summary and 1 ambient tag. That matches the gaps above, which are durations and periodic samples.

## The practice around the vocabulary

- **The Rubber Duck Pass.** `AGENTS.md` requires it at every sprint close. Of the last 15 `built` entries on the BLACKBOARD (lines 2054 to 2093), three carry one: 2064, 2088 (sprint 553) and 2093 (sprint 554a). The closes of sprints 544 to 552, the vision tools and the language kill switch, carry none. The pass's value depends on its external check surfaces (`TECHNIQUES.md` #5). This vocabulary has them, so the omission loses a real check, not a ceremony.
- **Sprint cards** 550 to 554a each carry a signal contract and an observation contract section.
- **Signal Reports.** `process/signal_reports/` holds 714 generated end-to-end reports, the last from 2026-09-12. Since then each sprint's report has been inline in the session, which the template allows. The `built` entry is the only durable record, so the missing Rubber Duck Passes are not recorded anywhere else.
- **The canonical home registry** (hard rule 7) has not been updated since 2026-11-11. Its vocabulary row names v0.65, and it has no row for `electron/invariants.ts`'s rule ids, which the vocabulary should own.

## What closes each finding

Each fix below is a vocabulary change. Each goes through a typed proposal, a version bump and a rationale entry (hard rule 2), and each lands in a stage of `SEQUENCE-2026-12-02-substrate-ui-refactor.md`.

| Finding | Fix | Stage |
|---|---|---|
| `TURN_ACCEPTED` without `by_reference` on `/api/agent` | Add the field (`0`). Remove the route if the Architect answers that question | A bug card now. Stage 13 if the route goes |
| Untyped server payloads | `gen_signals.py` emits one payload type per tag; `_Trace.emit` is overloaded per tag | Stage 6 |
| Upper layers out of step | Rewrite T4 over the batch tags; fix S5 and E3; split S8; complete the operators; remove `SIGNAL_REJECTED` from the binding; add the ambient cadence; add the missing 0.74 and 0.75 proposals; update the registry row. Extend the linter so every tag named in Layers 4 to 8 is live and every live tag has an operator | Stage 6, first card |
| Sixteen closed sets as strings, eleven repeated enums | Named value types, and the generated sets referenced by field | Stage 6 |
| E1's two readings; unbounded `detail` | A proposal that states E1's rule on paths; `detail` replaced by a typed reason or bounded again | Stage 5, with the typed error envelope |
| `TRANSCRIPT_ROW_DRAWN`, `EDITOR_KEY_REFUSED.key`, `API_REFUSED.cause` | Revise each note by proposal or fix the emit; `key` or a `how` field for menu clicks; a stable refusal id | Stages 4 and 6 |
| Tag literals in `App.tsx`, the harness and the spec | `Signal.X` imports; the lint covers `harness/`; `cli_version_picker` stops writing tag records | Stages 1 and 6 |
| Server work with no record | New server tags: turn ended (outcome, `ms`), interrupt landed, session ended and deleted, session changed (field name only, E1), run started, stream opened and closed, sign-in terminal started and closed, model probe (provider, outcome, `ms`), shutdown sweep with all seven buckets. `TURN_QUEUED` | Stages 2, 8 and 10 |
| Load failures and missing loads | A refused-load incident per area (`ROSTER_LOAD_FAILED` pattern), and `LANGUAGE_LOADED` plus the poller loads until the host folds them | Stage 2, then stage 11 removes the pollers |
| Time | `STREAM_BATCH_FOLDED.ms`; a long-frame incident from the Long Animation Frames API with a budget; request latency per area as a periodic summary | Stage 0, with the budgets |
| Meta's lenses and settings | `LENS_DRAWN` per lens (the open proposal); `SETTING_CHANGED` with the setting and its value from a closed set | Stage 9 |
| Ontology | EditorGroup, Buffer, Chip and FileWatch as entities with join keys; the record host and a fourth process value | Stage 8 for the host; stage 9 for the editor |
| Rubber Duck Pass missing | Every `built` entry carries it, as `AGENTS.md` states | Every card from now |
