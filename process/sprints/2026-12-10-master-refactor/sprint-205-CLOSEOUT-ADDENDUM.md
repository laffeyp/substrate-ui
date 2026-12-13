# Sprint 205 — closeout addendum (2026-12-13)

The close lists, among its observations, that run 2 writes `TranscriptCompacted` though nothing was compacted. That line is wrong: the compaction is true.

A served daemon with a temporary state folder and the deterministic driver took a session through one turn, an end and a second message. Run 2 holds `TranscriptCompacted` at seq 49: `dropped_seq_range` [17, 42], `kept_seq_start` 43, `reason` `driver_window_exceeded`, `tokens_before` 5,947, `tokens_after` 5,919. Seqs 17 to 42 are the first turn, from its `UserMessage` to the `SessionEnded` that ended it, so the history the model reads no longer holds it.

The cause is size. A session's opening prompt alone is about 5,900 tokens and the deterministic driver's window is 4,096, so the budget (`int(4096 * 0.6)`, 2,457) is below the head and every turn but the current one is dropped. `tests/orchestration/prompts/test_compaction_follows_the_window.py` holds both sides: a head that fits records no compaction, and a head over the budget drops exactly the first turn at the second.

Sprint 225 found no defect here and changed no code for it.
