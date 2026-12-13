# Sprint 214 — closeout addendum (2026-12-13)

The close says `TranscriptCompacted` is written at the second turn though nothing was compacted. That line is wrong: the compaction is true.

The deterministic driver's window is 4,096 tokens and a session's opening prompt alone is about 5,900, so the second turn drops the first from the history the model reads. A plain two-turn record through a served daemon shows it: `dropped_seq_range` [17, 34], `kept_seq_start` 35, `reason` `driver_window_exceeded`, `tokens_before` 5,948, `tokens_after` 5,922. Delegating or holding a run changes nothing in the rule.

`tests/orchestration/prompts/test_compaction_follows_the_window.py` holds both sides: a head that fits records no compaction, and a head over the budget drops exactly the first turn at the second. Sprint 225 found no defect here and changed no code for it.
