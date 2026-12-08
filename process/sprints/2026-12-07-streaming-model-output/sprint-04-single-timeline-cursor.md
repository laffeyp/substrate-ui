---
id: 04
status: closed
phase: 2
pass_kind: functional
---

## scope

Reveal a turn's streaming text on one clock, in record order, instead of each row on its own. Today `useRevealedText` runs a `requestAnimationFrame` per row, each metering its own text from an independent rate, so a turn's reasoning row and reply row pay out in parallel and race each other (the Architect watched reasoning fill while the reply lagged). Replace the per-row cursor with one cursor per pane over the live tail: the ordered run of still-revealing text rows (the `ModelThinking` and `ModelReply` rows of the current turn, in record `seq` order). One cursor counts total units revealed across that tail; a row shows `text.slice(0, clamp(cursor − rowStart, 0, rowLength))`, where `rowStart` is the summed length of the live rows before it. A row the cursor has not reached shows nothing; the row it is inside shows a prefix; rows it has passed show in full. Settled rows (a turn whose `Returned` has landed) and loaded history show in full at once, as now. The advance stays a pure function; the rAF only drives it. The rate and unit still come from `settings.ts` (the per-channel rates and the policies are a later sprint; here use the reply rate for the tail, and keep reasoning on the reasoning rate only if that falls out cleanly — otherwise one rate for the tail and note it). Done when: within a turn, reasoning reveals fully before the reply begins to reveal, both on one cursor at one pace; nothing in the view is shown ahead of the cursor; a loaded session shows everything at once; the advance is unit-tested as a pure function; and `npm run typecheck`, `npm run test:unit`, `npm run lint`, `npm run build` exit 0.

## prerequisites

- the shipped per-row reveal (committed): `web/reveal/transcript/reveal_text.ts`, U2.

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `WORKING_AGREEMENT.md` — build commands, the canonical home registry.
- `process/planning/2026-12-07-streaming-model-output/RESEARCH-2026-12-08-realtime-delivery-and-thinking-control-r1.md` — the design: the single timeline cursor and the display barrier (read "The gap the running app showed", "Two realities, and the barrier"). This sprint is R1; the three policies (R2) and the live keys (R3) are later.
- `web/reveal/transcript/reveal_text.ts` — the current per-row `advanceReveal` (pure) and `useRevealedText` (per-row rAF). R1 keeps a pure advance and moves the cursor to the pane/tail level.
- `web/reveal/transcript/Transcript.tsx` — how the pane renders its row list (windowed, sprint 529); the single cursor and the per-row visible-length computation live at this level, where the ordered row list is known.
- `web/reveal/transcript/Row.tsx`, `ModelReply.tsx`, `ThinkingCard.tsx` — a row renders the text it is handed; R1 hands each row its revealed prefix computed from the pane cursor.
- `web/vm/session_controller.ts` — the transcript rows and their order (`seq`), the `replyRowSeq`/`thinkingRowSeq` maps, and how a turn ends (`Returned`, `parkReason`); use these to bound the live tail (the current turn's still-revealing rows) versus settled rows.
- `process/planning/2026-09-14-flat-design-parity/PLAN-2026-09-14-r2-flat-design-parity.md` — the design canon (hard rule 8; this is UI-touching).
- `web/reveal/__tests__/reveal_cursor.spec.ts` — the existing pure-function spec style to extend.

## signal contract

### Emits

- None. Presentation; emits no signal and adds no vocabulary tag.

### Consumes

- `web/reveal/transcript/` components, `web/vm/session_controller.ts`.

### Invariants

- One cursor per pane over the live tail; no per-row independent clock remains for the tail.
- The reveal shows only text already arrived; the cursor never exceeds the live tail's total arrived length.
- Record order holds: a later-`seq` row does not reveal before an earlier-`seq` row in the same live tail.
- Settled rows and loaded history show in full immediately (no re-animation).
- The advance is a pure function; the rAF hook holds no business logic.
- No kernel change, no record change, no new vocabulary tag; the rate stays `localStorage`-only.

## artifact contract

### Files created

- A spec under `web/reveal/__tests__/` for the pure tail-advance / per-row visible-length function.

### Files modified

- `web/reveal/transcript/reveal_text.ts` — the pure advance over an ordered tail, and the single rAF driver.
- `web/reveal/transcript/Transcript.tsx` — compute the pane cursor and hand each live row its visible prefix.
- `web/reveal/transcript/ModelReply.tsx` / `ThinkingCard.tsx` — receive the prefix (if the feed changes shape).

### Content assertions

- A pure function takes the ordered live rows (their lengths), the last cursor, elapsed ms, rate, unit, and returns the new cursor and each row's visible length; it never exceeds the tail's total arrived length and preserves order (an earlier row reaches full before a later row begins).
- `reveal_text.ts` no longer starts one independent rAF per live row for the tail; one cursor drives the tail.
- A spec asserts: two live rows (reasoning then reply) reveal in order — the reply's visible length stays 0 until the reasoning's is full — and the cursor caps at the total.

### Command exit codes

- `npm run typecheck` returns 0
- `npm run test:unit` returns 0
- `npm run lint` returns 0
- `npm run build` returns 0

## observation contract

### Driving steps

- The pure function is driven directly in the spec; the component wiring is checked by typecheck/build; the live look is a `gates:electron` run, deferred.

### Expected state

- Within one turn: reasoning reveals to full, then the reply reveals, both on one cursor; neither races the other; the cursor stops at the arrived total; a settled turn shows full.

## done criteria

A turn's reasoning and reply reveal in record order on one pane cursor, nothing shown ahead of it, history instant, the advance unit-tested, the four gates green.

## notes

- **Zero comments, zero new docstrings.** No `//`/`#` comment lines, no new doc blocks, in any file you touch; the code documents itself. SPDX headers and `eslint-disable -- reason` are the only exceptions. Leave existing comments unchanged; grep your diffs and delete any you added.
- Scope guard: this sprint orders the live tail's TEXT rows (reasoning, reply) on one cursor. Do NOT build the three policies (real-time / offset / strict) — that is R2 — and do NOT build the live-speed keys — that is R3. Do not gate tool-card appearance on the cursor here unless it falls out trivially; if it does not, leave tool cards as they render today and note it.
- "Live tail" is the current turn's still-revealing rows. Bound it with what the controller already knows (`replyRowSeq`/`thinkingRowSeq`, `parkReason`/`Returned`): once a turn has returned, its rows are settled and show full. Do not re-animate a settled or historical row.
- Keep the pure advance testable without a DOM: it takes row lengths and timing, returns cursor and per-row visible counts. The rAF driver is thin.
- If the windowed transcript (sprint 529) makes a pane-level cursor awkward, STOP and report the obstacle rather than forcing it; the cursor must live where the ordered live-row list is known.

## self-review checklist

- [ ] Scope names one verifiable property: one cursor, reasoning-before-reply in order, history instant.
- [ ] `context_files` includes the design canon (hard rule 8) and the research doc.
- [ ] Emits honest (none).
- [ ] Artifact contract gradable; the order-preserving pure-function spec is concrete.
- [ ] Observation contract present; live look deferred to gates:electron.
- [ ] Scope held to the single timeline; policies and keys left to R2/R3.
