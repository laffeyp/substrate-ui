# Sprint 227 — closeout addendum

Correction, 2026-12-13. The last fix moved the body of `session_patch` into a helper, and a refusal reports as its `cause` the function that made it: the trace of a refused `PATCH` named `_apply_patch` where it had named `session_patch`. No test pinned the name. Sprint 228's comparison of the program before and after stage 5 found it. `session_patch` refuses again, and `session_patch_and_report` around it writes `SESSION_EDITED`; a test pins the cause.
