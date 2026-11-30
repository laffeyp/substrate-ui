# RESEARCH — the record-read stalls

*2026-11-29, round 1. Two incidents on 2026-11-29: the installed app (v1795982635) froze for about fifteen minutes on a 345 MB session, and the dev app stalled through the same day on a 45 MB session. One disease, several mouths. This document records the evidence for each, the mechanism, the holes verified, the unknowns named, and the fix directions with an airtight-or-bandaid verdict for each.*

## 1. Summary

Every path that reads a session record pays O(record) in bytes: most redeem every blob Claim Check, and the language view re-profiles every text. The record's mass is `PromptComposed` payloads — the assembled prompt with full history, written per model step, about 1.4 MB each — so the cost grows every turn. These reads run on the HTTP server's request threads under the GIL, and they convoy: each new request joins faster than the queue drains.

The heaviest member is the language view. `language_view` re-reads the whole record with `resolve_blobs=True` and re-computes textstat measures over every text, including every `PromptComposed` payload: **176.59 s** measured on the installed session's 345 MB record, **26.7 s** on the dev session's 45 MB record. The renderer fires it on every attach and after every `Returned`. Its server-side cache fills only at completion and has no in-flight coalescing, so every request that arrives before the first compute finishes starts its own full compute. A browser holds at most six concurrent connections to one origin, and each in-flight `/language` fetch holds one until its compute answers, so the pile-up also queued the picker's roster fetches client-side — the `deterministic`-only picker. The turn POST did reach the server (`TURN_ACCEPTED` proves the handler ran); it crawled inside the GIL convoy like every other request thread.

Separately, the turn queue and invariant T6 disagree. A message admitted while a turn runs waits on the per-session lock; its `UserMessage` lands only when the turn starts; T6 expects the ack within 10 s. Every message sent mid-turn breaks T6 by design. The dev session's three T6 breaks all trace to this, not to the reads.

## 2. Incident 1 — the installed app

Session `s_5c3366c20c6443a88dc2e3ec`: 10,413 frames, 345 MB, 35 turns. 463 `PromptComposed` payloads are blob stubs holding 327 MB. No `UserMessage` frame is blobbed (0 of 35). Trace `20261129-202240-416866`.

Timeline:

- 20:22:41 — boot; the boot scan finds 144 sessions, all ended.
- 20:25:07 — the pane attaches the session. The stream replays the whole record (the attach uses `resolve_blobs=True`), then closes with `end`: the previous server's SIGTERM shutdown had written `SessionEnded`/`RunFinalised` at the tail, and an ended session's stream closes after the backlog.
- 20:27:35 — the user presses Enter. `TURN_SUBMITTED`. T6 breaks at 20:27:45.
- 20:37:48 — the server emits `TURN_ACCEPTED`. Ten minutes after the submit.
- 20:40:37 — the stream reattaches (the controller's refresh path). 20:40:56 — the driver roster loads, 23 models; until then every new pane's picker showed only `deterministic`, the unanswered-roster row. 20:40:57 — `TURN_ACK`.
- Recovery arrives in a wave once the convoy drains.

A `sample` of the server (pid 36411, taken mid-freeze at ~103% CPU) shows six request threads, each inside a whole-record read (`list(read_record(...))` shapes under `gen_iternext`), every stack dominated by `take_gil` waits. The working leaves are `zlib_compress`, `sre_ucs2_charset`, `sre_ucs2_match`, `builtin_sum`, `_platform_memcmp`. Nothing else in the server compresses: `zlib_compress` is textstat's `compression_ratio` (the `LanguageProfile` payload carries the measure), and the `sre` frames are its regex measures. The threads were computing language views and reading records — not waiting on locks or network.

The members, with costs measured on this record:

| Member | Cost | Where |
| --- | --- | --- |
| The language view | 176.59 s per compute | `language_view`; fired on attach and on every `Returned` |
| The SSE attach replay | 1.55 s read+redeem, 0.35 s encode, 341 MB shipped | `_session_events`, `resolve_blobs=True` |
| The turn's pre-flight scan | 1.18 s | `_next_turn_index_from_record`, `resolve_blobs=True`, for one `UserMessage.turn_index` |
| The picker's roster fetch | starved | `/api/models`, normally fast |

The reconstruction that fits every timestamp and the sample: the attach fired `refreshLanguage`; the backlog drain fired it again as each `Returned` event processed; the first compute was still running when the later requests arrived, and the cache fills only at completion, so each request started its own full compute. Two or three concurrent computes, each 176.59 s uncontended, contend for the GIL and stretch each other toward fifteen minutes; the sample at ~20:36 caught them mid-flight. The attach replay, the turn's scan and the roster fetch starved behind them — which is the frozen pane, the `deterministic`-only picker and the ten-minute acceptance gap. The convoy drained around 20:37–20:41 and everything recovered in a wave. Direct proof would need per-request logging, which `/language` does not have; this reconstruction is the only story consistent with the sample's leaf frames, the measured 176.59 s, and the recovery wave.

The records rail and the interrupt path read the record raw (`_record_summary`, `_cancels` — both `resolve_blobs=False`), 0.30 s on this record: minor members, but they join the same class.

## 3. Incident 2 — the dev app

Session `s_71722d3e901144b58b55783d`: 12,465 frames, 45 MB, 120 blobbed `PromptComposed` payloads (36 MB). Trace `20261129-195123-6185d2`.

- **Three `INVARIANT_BROKEN` T6 events** — 20:03:04, 20:08:51, 00:19:37. Each is a message submitted while the session's own turn ran: the message queued on the per-session lock, its `UserMessage` could not land, and T6's 10 s window expired. The two long acceptance gaps (submit 20:02:54 → accept 20:08:22; submit 20:08:41 → accept 20:24:12) match the running turns' durations exactly. The queue works as designed; the invariant does not account for it.
- **The language endpoint faulted.** 00:13:19 `SERVER_FAULTED area=language error_type=BrokenPipeError where=_send`, surfaced as a 500. `language_view` takes 26.7 s on this record; the client — window-1, closing as window-2 opened at 00:13:20 — was gone before the compute finished. The same disease as incident 1, proven here by a fault rather than inferred from a sample.
- **A turn POST 500'd at 20:08:22** (`do_POST:4412`), four milliseconds after its `TURN_ACCEPTED`. Cause unknown: the dev server's stderr goes to a pipe and is logged nowhere. The installed app's main logs `[server-stderr]` lines; the dev main does not. Observability gap, and the next incident is equally blind without it.
- The record holds three `Returned interrupted` (Esc during running turns), a `SessionEnded user_end`, and a resume — the user's experience of the stalls.

## 4. Holes verified

- The renderer ignores `PromptComposed` outright: `KIND_DISPOSITION` marks it `ignored` (`web/vm/session_controller.ts`), `envelopeGist` returns `""` for it, `PLUMBING` hides it at the `app` level. No renderer consumer reads its payload text. The gates that read `PromptComposed` read it from disk — `session_prompt_once_across_restart.ts` resolves blobs from the files itself; `handoff_live.ts` runs `api.read_record` in a subprocess — not from the SSE stream.
- `UserMessage` frames are never blobbed (0 of 35 on the installed record, 0 of 13 here): the write path blobs only payloads over 64 KiB and a user message is far under. `_next_turn_index_from_record` with `resolve_blobs=False` therefore reads the same `turn_index` values; a blobbed `UserMessage` would already read as "no turn_index" through the existing `except` path.
- `ToolProgress` payloads can blob: 2 frames, 3.2 MB on the installed record (a single tool chunk over 64 KiB). The renderer folds these into tool cards, so the stream must keep redeeming `ToolProgress`.
- The language view needs the prompt bytes: `language_lines.py` profiles `p["text"]` and `p["system"]` of every `PromptComposed`. No flag flip removes its cost. Its measured cost is profiling, not redemption: `read_record` differs by ~0.8 s between `resolve_blobs` True and False on the installed record, while the view takes 176.59 s.
- The record already holds per-text measures: `LanguageProfile` frames (538 on the installed record, 30 here) carry `measures`, `source_seq`, `stream`, `turn_index`, `step`. The view recomputes from scratch what the record already holds per step.
- The language cache has no in-flight coalescing: `_session_language` checks `language_cache`, computes on a miss, and writes only at completion. Concurrent misses each compute in full.

## 5. Unknowns named

- The cause of the 20:08:22 turn POST 500. No traceback exists: dev stderr is piped, not logged.
- The exact decomposition of incident 1's ten-minute acceptance gap. One sample cannot order the members; every member is identified and every member is removed by the fixes below.
- Whether any gate counts the stream lens's rows at the `all` level, where `PromptComposed` rows show. None found; the fix below keeps every frame on the wire, so the question stays moot.

## 6. The fixes, and airtight or bandaid

1. **Kernel `_next_turn_index_from_record`: pass `resolve_blobs=False`.** Airtight. It reads only `UserMessage` payloads, which are never blobbed.
2. **The SSE streams (`_session_events`, `_record_events_by_path`): attach with `resolve_blobs=False` and redeem per frame every kind except `PromptComposed`.** Airtight, and better than skipping frames: every frame still reaches the client — seqs stay contiguous, the stream lens keeps its rows, the T4/T5/T6 high-water semantics and duplicate detection are unchanged — and only the 327 MB of `PromptComposed` redemption disappears, while the blobbed `ToolProgress` chunks still redeem so tool cards keep their text. The one visible change: the inspector shows a claim check (`{"$blob","bytes"}`) for a blobbed `PromptComposed` row instead of the full prompt text — honest, because that is what the record holds. Skipping the frames server-side instead would be the bandaid: it thins the envelope population the client's lenses and invariants observe.
3. **The language view.** Two changes, both real fixes. (a) Coalesce in-flight computes in `_session_language` — one thread computes, concurrent requests wait for it — so a backlog drain can no longer chain 176-second rounds. (b) Compute incrementally from the `LanguageProfile` frames the record already holds, instead of re-profiling every text per request. (a) is small and removes the convoy's self-sustain; (b) is kernel work in `language_view.py` and removes the O(total text) cost. A cache keyed on record size alone is the bandaid that failed here.
4. **The turn queue vs T6.** A vocabulary decision, not a code patch: either the ack lands at admission (a queued message is accepted — a new signal, or `TURN_ACK` on admission), or T6's window must account for a message queued behind a running turn. As it stands, every message sent mid-turn breaks T6 by design; the dev session's three breaks are that, not a defect in the queue.
5. **The dev main logs the server's stderr** as the installed main does (`[server-stderr]` lines), so the next 500 has a traceback.
6. **The minor members** — the records rail, the interrupt path's `_cancels` — read raw already; they stay as they are unless a measurement names them.

## 7. What this is not

Not a regression from the 2026-11-29 build (v1795982635, kernel `e37f1540`). The redemption paths are Sprint 095/214c code; the language view is UI sprint 168/169 code. The record grows about 1.4 MB per model step, so every long session walks into this; these two incidents are the first sessions long enough to notice.
