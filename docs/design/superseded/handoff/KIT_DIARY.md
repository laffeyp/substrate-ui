# KIT_DIARY — Substrate Shell (design phase)

*What sdd-kit-2 did well and badly when applied to a DESIGN phase (the kit was written for build phases). Entries per round/halt/decision. Findings numbered for propagation upstream.*

---

## Hypothesis tracking

| # | Hypothesis | Verdict | Evidence |
|---|---|---|---|
| H1 | The kit's correctness discipline (dual-contract thinking) transfers to design: "every shown thing exists in source" is checkable like a test | **confirmed** | Three correctness passes caught invented slash commands, invented verdict semantics, invented "replay-safe" chrome; the registry design later converged exactly with sprint-054 code |
| H2 | Sheet/prototype parity (two artifact forms, one truth) is sustainable by discipline alone | **partially** | Needed explicit re-sync twice; survived only after checkpoint parity became a stated rule (D25) with same-round updates |
| H3 | Append-only, no-deletions history (turns, versions, struck-through decisions) pays for its bulk | **confirmed** | Every "what got lost?" question was answered by diffing versions; the FUNCTIONALITY.md checklist was derivable BECAUSE v1–v5 existed |
| H4 | An Architect working by voice can drive a kit-disciplined process | **partially** | Works, but voice transcripts carry contradictions the Agent must normalize (e.g. the drop-zone description later disowned: "I described it wrong — do the standard thing"); the kit needs an explicit "Architect self-correction" convention |

---

## Entries

### 2026-08-31 (rounds 1–2) — Directions and the command-first lock

**What happened:** Opening exploration ran as option sheets (3–4 full-size frames per turn, ids, newest-on-top); the Architect answered by voice; the synthesis (command-first, very terminal, machinery hidden) locked within two rounds.

**What worked:** The option-sheet form IS a sprint card for design — small, closeable, with an explicit verdict. Stable option ids (1a, 2c) gave the voice transcripts something to grip.

**What got in the way:** The first frames invented functionality (slash commands, palette conventions) because no correctness contract existed yet; it had to be retrofitted by a dedicated pass.

**Next kit version:** 1. Design phases need the correctness contract stated at round zero, not discovered at round three. 2. The kit should name "option sheet" as the design-phase sprint-card equivalent.

### 2026-08-31 (rounds 3–8) — Parity and the locked catalog

**What happened:** The sheet grew to a locked catalog (turn 15) while a clickable prototype chased it; parity drifted twice and was re-synced; the lock/speculative boundary (D47) was drawn explicitly.

**What worked:** The two-artifact model (authored frames + working prototype) surfaces different defect classes — the sheet catches design-law violations, the prototype catches mechanical lies. Both were needed.

**What got in the way:** Without a stated parity rule, each artifact silently became "the real one" for a while. The Architect experienced this as "everything is broken" when the prototype lagged the sheet.

**Next kit version:** 3. Two-artifact parity should be a named kit discipline with a same-round update rule (our D25).

### 2026-08-31 (rounds 9–12) — Mechanics, regressions, and the checklist

**What happened:** Pane mechanics (splits, drag, resize) landed across four prototype versions; three rounds lost previously-shipped functionality (static revealed-header controls; header identity stripped by a width ladder; a tandem duplication from a stale string anchor that corrupted the file). The Architect demanded — correctly — a mechanical answer: FUNCTIONALITY.md, every interaction with its owning version.

**What worked:** Version-per-file history made every regression diffable and every restoration a lift from the older file. The truncation-refusal safeguard caught one bad write; string-anchor verification (`x0`/`x2` errors) caught two more before damage.

**What got in the way:** Blind string-splice editing on a large single-file artifact is the design-phase equivalent of editing without tests: the tandem-duplication incident happened because an anchor phrase had been removed by an earlier pass and the splice math went negative silently. The Architect saw a broken product with no explanation.

**Next kit version:** 4. A FUNCTIONALITY.md-style interaction checklist should be a standing artifact for any phase with a living prototype, updated same-round (this is the design-phase dual contract). 5. Kit should mandate sanity assertions around mechanical edits (count anchors before slicing; balance checks after). 6. "Regression = diff against the owning version" deserves a named place in the working agreement.

### 2026-09-01 (round 13) — Architecture round and vocabulary

**What happened:** The Architect redirected from UI rounds to architecture: what is the collection, what layer owns state, how do comparable apps ship. The Agent drafted docs; the Architect corrected the model twice (intermediate layer → imported package; arrangements → one word, the collection) and once against the live codebase (registry had moved INTO substrate — sprint 054 — closing FD-1).

**What worked:** Checking the mounted source before finalizing docs caught the registry move; the "flagged functional divergence" convention (FD-1) resolved exactly as designed — flagged, then closed by reality.

**What got in the way:** The Agent's first architecture doc was written from best practices instead of from the repo's current state; the Architect had to say "check the workings of everything that currently exists before you drop the diagram." Vocabulary corrections arrived twice for the same concept because the first amendment split the concept instead of unifying it.

**Next kit version:** 7. Architecture docs in a design phase get the same correctness contract as UI frames: read the source first, best practices second. 8. Vocabulary decisions should be recorded as REPLACEMENTS ("one word: X; Y is banned"), not as distinctions, unless the Architect explicitly draws a distinction.

### 2026-09-01 — Halt: mobile turn rejected

**What happened:** Turn 18 (mobile) shipped as hand-drawn approximations of phone chrome; the Architect rejected it ("what was that pathetic attempt") and specified real iPhone frames + a fully-fleshed mechanical translation. Redo interrupted by the request for this diary and blackboard; resumes next round.

**What worked:** The rejection is cheap because turns are append-only — the redo is a new turn, not a rewrite fight.

**What got in the way:** The Agent scoped mobile as a sketch when the project's own standard (real frames, full mechanics, correctness) was already established — the standard wasn't applied uniformly across surfaces.

**Next kit version:** 9. The phase's quality bar applies to EVERY artifact in the phase, including speculative ones; "speculative" licenses unratified content, never lower craft.

---

## Phase boundary syntheses

*(Design phase not yet closed. At close: verdicts on H1–H4 and the through-line.)*

---

## Project-close synthesis

*(pending)*
