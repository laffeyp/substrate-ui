---
id: 02
status: closed
phase: 1
pass_kind: functional
---

## scope

Reveal a streaming reply and its reasoning at a metered rate instead of jumping to whatever has arrived. Today the reply row (U1) and the thinking row grow to the full accumulated text the instant each `ModelReplyFragment`/`ModelThinking` frame lands. Add a reveal cursor between the accumulated text and the rendered text: the row holds all the text that has arrived, and the component shows a prefix that advances at a rate and a step unit, capped at the arrived length. Three behaviours fall out of one rate: a very high rate (or a zero delay) reveals everything at once; a rate that matches arrival tracks the buffer; a low rate drips the text out slower than it arrived. The reveal never outruns arrival — it shows only text already in the row. The reveal math is a pure function, unit-tested; the animation (requestAnimationFrame) only calls it. The rate and step unit are read from `web/app/state/settings.ts` with working defaults, so this sprint works before the dial (U3) exists. Done when: a reply row and a thinking row reveal their text progressively at the default rate, the reveal pure function is unit-tested, `npm run typecheck`, `npm run test:unit`, `npm run lint`, `npm run build` exit 0.

## prerequisites

- U1 (the reply row accumulates `ModelReplyFragment`; committed)

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `WORKING_AGREEMENT.md` — build commands, the canonical home registry, the terminal-typography settings (`terminalType`) the transcript reads.
- `web/reveal/transcript/ModelReply.tsx` — renders a reply/thinking row's `text` through markdown, memoized on `text`. The reveal wraps or feeds this; keep its rendering.
- `web/reveal/transcript/ThinkingCard.tsx` — the thinking row (collapsible, renders through `ReplyBlocks`). The reveal applies to it too.
- `web/reveal/transcript/Transcript.tsx` — how rows render and re-render; the `view` modes and the rAF scroll. The reveal must not fight the scroll anchor.
- `web/reveal/transcript/ProgressStream.tsx` — the existing live-text pane, for how streaming text is drawn today.
- `web/app/state/settings.ts` — the per-window `localStorage` store; read the rate and step unit from here with defaults. Do not add the UI control (that is U3); add only the stored fields and their defaults, or read a default inline if the fields are U3's to add — keep this sprint's settings change to the stored value and its default.
- `process/planning/2026-09-14-flat-design-parity/PLAN-2026-09-14-r2-flat-design-parity.md` — the design canon for the transcript's flat look (hard rule 8).
- `../substrate/process/planning/2026-12-07-streaming-model-output/PLAN-2026-12-07-streaming-model-output-r2.md` — the design; the presentation-layer section and the "Two limitations" (the cursor paces text, not record frames; old records have no true cadence).
- `web/reveal/__tests__/` — the spec style for a pure-function unit test.

## signal contract

### Emits

- None. The reveal is presentation; it emits no signal and adds no vocabulary tag.

### Consumes

- `web/reveal/transcript/` components, `web/app/state/settings.ts`.

### Invariants

- The reveal shows only text already in the row; the cursor is capped at the arrived length and never shows text that has not arrived.
- The reveal rate and step unit come from settings (presentation-only, `localStorage`), never from the record or the server.
- The reveal logic is a pure function (arrived length or text, last cursor, elapsed ms, rate, step unit) → new cursor; the component's rAF calls it and holds no business logic.
- `ModelReply.tsx`'s markdown rendering is unchanged; the reveal feeds it a prefix.
- The scroll anchor (`useScrollAnchor`) still follows the growing text.

## artifact contract

### Files created

- A reveal helper/hook module under `web/reveal/transcript/` holding the pure reveal function and the rAF hook.
- A spec under `web/reveal/__tests__/` for the pure reveal function.

### Files modified

- `web/reveal/transcript/ModelReply.tsx` and/or `ThinkingCard.tsx` — feed the revealed prefix.
- `web/app/state/settings.ts` — the stored rate and step-unit fields and their defaults (not the UI control).

### Content assertions

- A pure function exists that, given the arrived text (or its length), the last cursor, elapsed time, a rate and a step unit, returns the new cursor, and never exceeds the arrived length.
- The reveal component renders `text.slice(0, cursor)` (or the step-unit equivalent) through the existing `ModelReply` renderer.
- `settings.ts` carries a reveal rate and step unit with defaults; no server or record write.
- A spec asserts the pure function: at a given rate it advances the cursor by the expected amount over an elapsed span, caps at the arrived length, and jumps to the end at the instant rate.

### Command exit codes

- `npm run typecheck` returns 0
- `npm run test:unit` returns 0
- `npm run lint` returns 0
- `npm run build` returns 0

## observation contract

### Driving steps

- The pure reveal function is driven directly in the spec (no Electron): feed arrived lengths, elapsed spans, rates, and step units; assert the cursor sequence.
- The component wiring is checked by typecheck/build; a full visual check is a `gates:electron` run, deferred to the build-and-install chapter.

### Expected state

- At the default rate, the cursor advances over time and stops at the arrived length; at the instant rate it equals the arrived length immediately; it never exceeds the arrived length.

## done criteria

A reply and a thinking row reveal their text progressively at a default rate read from settings, the reveal math is a unit-tested pure function, and the four gates are green.

## notes

- **Zero comments, zero new docstrings.** No `//`/`#` comment lines, no new doc blocks, in any file you touch. The code documents itself. SPDX headers and `eslint-disable -- reason` directives are the only exceptions; the reason after `--` is required by this repo. Leave existing comments unchanged.
- Keep the business logic in the pure function so it is testable without a DOM or a timer. The rAF hook is a thin driver: on each frame, compute the new cursor from elapsed time and set state. Cancel the rAF when the row is fully revealed and arrival has ended.
- Do not build the settings UI control here; that is U3. This sprint adds the stored field + default and reads it, so the reveal works at a sensible default now.
- Step units to support: at least characters and words (U3 adds the viewer's choice among them; sentence/chunk may be added in U3). Pick a sensible default (for example, words at a readable rate, or as-fast-as-arrives) and state which you chose.
- The reveal paces text the window re-tokenizes; it does not replay record-frame timing. Old records whose frames share one timestamp reveal at the dialed rate over the whole text, which is correct and expected (the kernel plan's limitation note).
- Do not fight `useScrollAnchor`: the row's height grows as text reveals; the anchor should keep following. If the reveal breaks follow-scroll, fix the interaction, do not disable the anchor.

## self-review checklist

- [ ] Scope names one verifiable property: text reveals at a metered rate, capped at arrival, math in a pure function.
- [ ] `context_files` includes the design canon (hard rule 8, UI-touching) and the settings store.
- [ ] Emits honest (none).
- [ ] Artifact contract gradable; the pure-function spec is concrete.
- [ ] Observation contract present; the visual check is deferred to gates:electron.
- [ ] ≤2 source files for the mechanism (the reveal module + the component feed), plus the settings field and the spec; if it grows past that, split.
