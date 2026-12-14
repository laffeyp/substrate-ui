# Disposition of the third direction review, 2026-12-11

1. **B9 merged without a close or its observation record.** Applied: sprint 116's close carries the frame-by-frame observation against 0.8's RUN-BOUNDARY and a Rubber Duck Pass; 118 closed.
2. **The ended-session guard was pinned green.** Applied: its test is a strict expected failure stating the target (a save reaches the record as the next run), naming O-18 (`5df754f9`). B9 already made a turn into an ended session start the next run, which part of O-18 covered; O-18's card, when written, starts from that.
3. **Sprint 123 was a size card in the wrong layer.** Applied: withdrawn before merge; the record-status code stays in `registry.py` until stage 5's split into orchestration.
4. **The E501 list has no shrink check.** Recorded for the stage-end check card: a script that fails when `per-file-ignores` gains an entry, the way the size baselines fail.
5. **The two-repository merge lock, stage 5-6 behaviour proof, and the check scripts that read the main checkout and the working tree.** Recorded for stage 4-5 card writing. Pushes go in pairs: substrate first, then substrate-ui.
