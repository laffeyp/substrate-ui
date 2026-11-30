# RESEARCH — the model's thinking output

*2026-11-30, round 2. Supersedes `RESEARCH-2026-11-29-thinking-output-r1.md`, which moved to `superseded/`. Round 1 established the facts in the record and the design. This round records the verification pass against the kernel and the app before any card was written, and corrects three things round 1 got wrong or left out. The Architect's ruling stands unchanged: the thinking goes on the record in full (BLACKBOARD 2026-11-29, `user`).*

## 1. Summary

Round 1's central claim holds against the source. Thinking is on by default, the request is one blocking round trip, the parse reads `message.content` and discards `message.thinking`, and the usage already counts what the text would have been. The seam the switch needs exists end to end, and the prompt stays clean for the reason round 1 named.

Three corrections change the cards, not the design:

- **The vocabulary version.** Round 1 said v0.15 is in force and proposed v0.17. The file's highest ratified version is v0.23 (§ AH, 2026-11-14). The proposal is **v0.24, section AI**.
- **The `ToolProgress` precedent may mislead.** Round 1 named it "the chunked-delta precedent" and described its registration as if it were the route a producer-emitted kind takes. It is an injected kind written by a worker thread, declared in `INJECTED_EVENT_KINDS` precisely because no producer registers it, and rendered from a bespoke side-channel rather than the envelope path. The precedent is real as "chunks live on the record"; it misleads as "this is the shape to copy".
- **The switch's display has nothing to read.** `Snapshot` carries no `think` field and the attach does not ask for `driver_params`, so `/think` with no argument cannot print the current value and the bar line has nothing to draw. Round 1 drew the bar-line entry; the field it needs was not in the plan.

## 2. The corrections

### 2.1 The vocabulary version: v0.24, section AI

Round 1 §6: "the session vocabulary is at v0.15 in force (v0.16–v0.16.3 withdrawn, 2026-10-14) … the proposal is v0.17."

What `../substrate/process/signals/session-vocabulary.md` says: v0.17 was ratified on 2026-11-05 (§ AB, `FileWritten`), and v0.18 (§ AC), v0.19 (§ AD), v0.20 (§ AE), v0.21 (§ AF), v0.22 (§ AG) and v0.23 (§ AH) followed. The header block's status lines stop at v0.20; § AG and § AH carry v0.22 and v0.23 in their own headings, and § AH is the last section. The withdrawn v0.16 series stays withdrawn and its numbers are not reused.

So the next free version is **v0.24** and the next free section letter is **AI**. A v0.17 proposal would collide with `FileWritten`. The process round 1 described — draft, ratify on the grounds, record, bump — is unchanged.

### 2.2 The `ToolProgress` precedent may mislead

Round 1 §5 named `ToolProgress` "the chunked-delta precedent" and §6 pointed at `INJECTED_EVENT_KINDS` as the way a new kind reaches `gen_kinds`. Three things in the code say that framing is wrong in three places:

- **Its emission route is a thread injection, not a producer yield.** `ToolProgress` is posted by `Runtime.inject_event` from inside a tool body running in `asyncio.to_thread`, and its envelope lands with `producer=null` — its own docstring says so (`tool_loop/__init__.py:110`).
- **Its registration route is a workaround.** It sits in `INJECTED_EVENT_KINDS` (`tool_loop/__init__.py:137`) because the registration cannot see a kind nobody registers. The model producer registers its own kinds on its schema list: the record's `substrate.RunStarted` names `ModelReply`, `PromptComposed`, `ToolCall`, `HarnessToolCall`, `HarnessToolResult`, `BackgroundTaskEnded`, `TranscriptCompacted` and `TopologyRunEnded` under `kind: "model"`. `gen_kinds.py` reads both routes — `reg.producer_kinds.values()` for the first, `INJECTED_EVENT_KINDS` for the second — and `ModelThinking` takes the first.
- **Its renderer route is not the envelope path.** `progressByCallId[cid]` is a side-channel keyed by `call_id`, joined per animation frame and trimmed to 1,000 lines (`STREAM_LINE_LIMIT` in `session_controller.ts`); `ToolCard` reads it directly. A new row that follows `ToolProgress` would build a second side-channel instead of deriving a row from the envelope stream.

What does transfer, and is worth keeping: chunks on the record carrying a monotonic byte `offset` and an `eof`, so a later reader reassembles the text without gaps; coalescing before the frame is written; and a row sealed by `eof` **or** by the paired later event — `ToolProgress`'s `eof=True` or its `ToolResult`, and for thinking the `eof` chunk or the step's `ModelReply`.

What does not transfer: `inject_event`, `INJECTED_EVENT_KINDS`, and `progressByCallId`.

### 2.3 The streaming shape that does hold

The other precedent round 1 named is the right one, with one difference worth stating. `_model_factory`'s `_model` is an async generator. On the harness path it yields `HarnessToolCall` and `HarnessToolResult` from inside the generator *while the call is in flight*, before the step's `ModelReply` (`session/__init__.py:789`, `967`, `975`). A producer yielding events mid-call is the established shape, on the event loop, with no thread hop.

The difference: those yields are whole events, one per harness tool call. `ModelThinking` would be the first kind a producer yields as a *sequence of chunks within one call*. The mechanism is the same `yield` from the same generator; the cadence is new, and coalescing at ~250 ms (round 1 §5) is what keeps the new cadence from moving the record's frame arithmetic.

## 3. What round 1 got right, verified this round

| Round 1 claim | Evidence read this round | Verdict |
|---|---|---|
| Thinking is on by default | `server.py:388` probes, `server.py:395` `think=bool(p.get("think", think_default))` | holds |
| The call is one blocking round trip | `adapters/models.py` `_request`: `"stream": False` | holds |
| The parse discards the thinking | `_content` reads `message.content` only and `.strip()`s it | holds |
| The usage already counts it | `_usage` reads `eval_count` as `completion_tokens`, `prompt_eval_count` as `prompt_tokens` | holds |
| The prompt stays clean by construction | `TURN_EVENT_KINDS` (`transcript.py:82`) is a twelve-kind frozenset; a new kind is not in it | holds |
| The mid-session PATCH seam works | `_session_patch` takes `driver_params`; `SessionRegistry.set_driver_params` (`topologies/session_registry.py:720`) validates the seven keys and rolls the manifest forward atomically | holds |
| PATCH is replace-semantics | the handler's own comment ("null clears every override") and the docstring; an empty dict is falsy at the server and clears the same way | holds — and the merge is the one real trap |
| The model-step branch beats the protocol | `_streams` (`session/__init__.py:868`) is `isinstance(driver, StreamingResponder) and bool(driver.stream_format)`; `OllamaResponder` carries none of `astream`, `stream_format`, `system_channel`, so it is excluded today | holds |
| `ModelReply` is unchanged | a new kind leaves the reply, its `stop_reason` and its usage alone | holds |

One thing round 1 did not mention: the repository carries **two** vocabularies. The kernel's session vocabulary gains `ModelThinking` at v0.24 § AI. The window's own vocabulary (`web/vm/signals/versions/current.json`, v0.76) is a different file with a different version line, and it gains a tag only if the renderer needs one (the fold toggle in sprint 3, if it lands, is v0.77). Sprint 2 must not bump the window's file; sprint 3 may.

## 4. What the switch does not record

A mid-session `/think` reaches the manifest and the next turn's responder and writes nothing to the session record. `SessionChanged.field` covers `driver`, `bundle`, `per_turn` and `date` — not `driver_params`. So the record cannot say, of a turn already run, whether it ran with thinking on.

Round 1 missed this. It closes itself in sprint 2: once `ModelThinking` frames are on the record, a turn with thinking off is the turn with no `ModelThinking` frames, and a turn with it on carries them before its `ModelReply`. Sprint 1 records the gap as `deferred` with that revisit condition. Adding a kernel field now would invent a record entry for a fact the thinking frames will carry next sprint.

The same holds for a pre-session pick: `SessionStarted` has no `driver_params` field, so the open's `think` is not on the record either. Same disposition, same revisit condition.

## 5. The corrected build order

Three sprints, normal-sized under the Architect's 2026-11-29 cadence ruling. Numbers continue from card 552.

1. **Sprint 553 — the switch.** `Snapshot.think`, the attach read of `driver_params`, `/think on|off|auto` with the merge, the bar-line tail entry, the spec update. Six files. Substrate-ui only. No vocabulary change in either file.
2. **Sprint 554 — the kernel.** `ModelThinking` on the model producer's schema list (not `INJECTED_EVENT_KINDS`), vocabulary v0.24 § AI, `OllamaResponder`'s streaming branch called from the model step, coalesced at ~250 ms, `gen_kinds`, the prompt-clean test, and the stale comment beside `"think": self._think` corrected.
3. **Sprint 555 — the renderer.** The disposition, the row, the live stream from the envelope path, the fold to a summary line, the toggle tag, the Electron gate.

Sprint 2 and sprint 3 may merge if the kernel half lands clean.

## 6. What remains unverified

The measurements round 1 used — the 3.1% and 11.9% visible-token shares, the 345 MB and 45 MB record sizes, the 176.59 s language view — were not re-measured this round. They rest on the BLACKBOARD `surfaced` entries of 2026-11-29 and the two companion research documents. The verification pass read the code paths those measurements describe; it did not re-run them.

## 7. Sign-off

Round 2, 2026-11-30. The two corrections that touch the kernel (the vocabulary version, the `ToolProgress` route) and the one that widens sprint 1 (the missing display field) are recorded above with their evidence. The design round 1 closed is unchanged; the cards follow.
