# EDITOR-WATCH correction report

Changed only `web/editor/centre/use_shown_file.ts` and new `web/editor/__tests__/shown_file_watch.spec.ts` in refactor-staging/substrate-ui. No commit, vocabulary change, gate change, build, or app termination.

The initial file/diff requests now await the active watch's first ready. That event releases those requests instead of scheduling a second read. Later ready events retain the existing coalesced refresh. A watch error releases the pending initial read so transport failure does not prevent opening; readiness after that fallback refreshes the potentially missed interval. Cleanup releases the pending promise, with the read effect's live flag preventing requests for an abandoned tab. Cache placement stays synchronous and dirty/stale/write guards remain intact.

## Commands and outcomes

All test/check commands ran in the specified staging UI directory with `SUBSTRATE_TEST_SHOW_WINDOWS=0 SUBSTRATE_TEST_DESKTOP=0 SUBSTRATE_UI_DEBUG=0`.

- `npx tsx --test web/editor/__tests__/shown_file_watch.spec.ts`: exit 0; 1 passed, 0 failed (initial run and final formatted/fixed run).
- `npm run typecheck`: initial exit 2 due to test-only jsdom Window typing; fixed explicit boundary cast; final exit 0 (`tsc --noEmit`).
- `npx eslint web/editor/centre/use_shown_file.ts web/editor/__tests__/shown_file_watch.spec.ts`: initial exit 1 due to test formatting/names/async handling; fixed; final exit 0, no output.
- `npx tsx --test web/editor/__tests__/*.spec.ts`: exit 0; 45 passed, 0 failed.
- `npx prettier --write web/editor/centre/use_shown_file.ts web/editor/__tests__/shown_file_watch.spec.ts`: exit 0.

## Readiness/read sequence and signal trace

This unit regression drives the real React hook and real WindowEventSource/window port protocol through a controlled port. It observes actual outgoing file requests, not synthesized FILE_READ signals.

1. Open a.txt, hold initial ready: zero reads. Deliver ready: one read, no delayed duplicate.
2. Open b.txt, c.txt, b.txt with individual ready handshakes: total four reads for four openings.
3. Unrelated-path change: still four. Two relevant change frames: coalesce to fifth read.
4. Nonfatal stream ending, reconnect, ready: sixth read.
5. Switch waiting.txt to next.txt before ready: only next.txt reads (seventh); late old ready and old response cannot update it.
6. New fallback.txt watch fails before ready: eighth read proceeds. Reconnect ready: ninth read covers the blind interval.
7. Ninth response contains changed disk text while the shown buffer is dirty: local text remains unchanged.

FILE_READ continues to be emitted by the unchanged service request implementation; EDITOR_DRAWN remains owned by unchanged drawing instrumentation. Neither runtime signal is captured by this unit fixture. Exact mounted signal evidence and the original four-read encoding assertion remain the supervisor's acceptance work.

## Rubber Duck pass

Sequence narration: the tested request sequence is four initial file reads, one relevant change refresh, one reconnect refresh, one surviving rapid-switch read, one error fallback read and one recovery refresh. No runtime signal schema changed or synthetic runtime capture claimed.

- Timing surprise, resolved-here: initial ready formerly scheduled a second read after the eager initial read; now it releases the single initial read after watch snapshot establishment.
- Missing pair, recorded: unit requests are not runtime FILE_READ/EDITOR_DRAWN captures. Supervisor must run unchanged mounted editor_centre and external file-watch gates.
- No observed ordering violation, payload anomaly, vocabulary gap, or tone trace.

Unproven cases: real mounted cache display/scroll and binary rendering await supervisor gates. The first watch open is bounded by existing transport deadlines; an already-open stream that never emits either ready or error would leave an uncached initial read pending. Both supplied service and daemon watch protocols require ready after the snapshot; this malformed/stalled-open case has no new hook timer. Service refusal-to-daemon fallback uses the same protocol and is covered by contract inspection, not a mounted fallback run here.
