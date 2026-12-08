---
id: 12
status: pending
phase: 5
pass_kind: functional
repo: substrate-ui
---

## scope

The end-to-end gate missing for the reveal's visible timing: the single-timeline ordering (sprint-04), the three display policies (sprint-05), and pause/jump-to-live (sprint-07). These have unit tests of the pure cursor functions and nothing that drives the real reveal. This gate launches Electron, feeds a scripted live stream through the controller, and asserts the revealed text over time.

The trick that makes timing observable: set a SLOW reveal rate first (`globalThis.__substrateSettings.set({ revealRate: 3, revealRateThinking: 3, revealUnit: "word" })`), so metering takes seconds, not a frame. The stream is injected, not produced by a model (the deterministic driver has no reasoning): bind a pane, run one turn to open it, then inject a `ModelThinking` frame and `ModelReplyFragment` frames for the current turn through `window.__vm.get(1).handleEnvelope(sessionId, {...})`, WITHOUT a terminal `ModelReply`, so the tail stays live and meters. Read each row's revealed length by its `textContent` (the reveal hands a row text already sliced to the cursor), located by `data-stream-row="<seq>"`.

Three scenarios, each from a fresh injected turn:

- **Ordering (strict).** With the default strict policy and the slow rate, inject a long thinking frame and reply fragments. Assert the reply row's `textContent` is empty while the thinking row is still filling, and that the reply only grows once the thinking row is full. This is the single-timeline property.
- **Policies.** Set `revealPolicy: "realtime"` and inject a turn; assert both rows reach full `textContent` within a short wait (no metering). Set `revealPolicy: "strict"` and inject a turn; assert the reply is still empty a moment after injection (metering). Set `revealPolicy: "offset"` with a small `revealOffsetCap`; assert the revealed total stays within the cap of the arrived total (it never falls far behind).
- **Pause / jump-to-live (strict).** Mid-reveal, press ⌘.; assert the revealed length does not grow over ~500 ms (frozen). Press ⌘. again; assert it resumes growing. On a fresh mid-reveal turn press ⌘⇧.; assert the revealed length jumps to the arrived total at once.

Done when: the gate drives these three scenarios in the real app and asserts the revealed `textContent`; it passes; it is registered in the `gates:electron` chain; and it is robust — it asserts relative properties (empty-vs-growing, within-cap, frozen-vs-growing), never exact pixels or frame-exact timing.

## prerequisites

- sprint-04 (R1 timeline, `e3528da5`), sprint-05 (policies, `9007d933`), sprint-07 (pause/jump, `2b9f1c36`), all committed; sprint-11 (`reveal_keys.ts`) as the injection + store-read pattern.

## context_files

- `../sdd-kit-3/AGENTS.md` — the working agreement (read in full).
- `WORKING_AGREEMENT.md` — gates live under `harness/shakeout/`, register in `package.json`.
- `harness/shakeout/reveal_keys.ts` (committed this epic) — the closest pattern: binds a pane, runs a turn, injects a `ModelThinking` frame via `window.__vm.get(1).handleEnvelope`, reads `globalThis.__substrateSettings`. Copy its skeleton and its injection call.
- `harness/shakeout/stream_follows_bottom.ts` — how a gate finds rows (`data-stream-row`), waits (`waitForExpression`), and settles.
- `harness/shakeout/lib/electron.ts` — `launchArgs`, `waitForApp`, `bindPaneAsUser`, `settled`, `waitForExpression`.
- `web/reveal/transcript/Row.tsx` — how a row renders by role and carries `data-stream-row`; the model and thinking rows show text sliced to the cursor, so `textContent` is the revealed length. Read it to locate the reply row vs the thinking row for a turn.
- `web/reveal/transcript/reveal_text.ts` — `liveTailOf` (what counts as the live tail: a user/ended/park boundary then the thinking/model rows), `policyCursor`, `displayedCursor`; the behaviour the gate observes. The injected frames must form a live tail (a user row then the thinking/model rows, no terminal reply).
- `web/vm/session_controller.ts` — `handleEnvelope(sessionId, env)` and the envelope kinds `ModelThinking` / `ModelReplyFragment` (their payload fields: `chunk`, `offset`, `eof`, `turn_index`, `step`); the injected frames must match these shapes.
- `web/app/state/settings.ts` — `globalThis.__substrateSettings` with `.set({...})` and `.getSnapshot()`; `revealRate`, `revealRateThinking`, `revealUnit`, `revealPolicy`, `revealOffsetCap`.

## signal contract

### Emits

- None new.

### Consumes

- `harness/shakeout/`, the controller's `handleEnvelope`, `globalThis.__substrateSettings`, the reveal DOM.

### Invariants

- The gate drives the real reveal (injected frames through `handleEnvelope`, the real render and rAF), not the pure functions directly.
- It asserts relative, robust properties: reply empty while reasoning fills; both full at once under real-time; reply still metering under strict; revealed total within the cap under offset; length frozen under pause; length full after jump-to-live.
- It sets a slow rate so timing is observable and the asserts are not frame-races; waits use `waitForExpression` with generous timeouts.
- Each scenario starts from a fresh injected turn so earlier state does not leak.
- Deterministic driver only; no live model; no network.

## artifact contract

### Files created

- `harness/shakeout/reveal_timing.ts` — the gate.

### Files modified

- `package.json` — register `reveal_timing` in the `gates:electron` chain, near `reveal_keys`.

### Content assertions

- Ordering: a test step asserts the reply row `textContent` is empty (length 0) while the thinking row `textContent` is shorter than the full thinking text, and the reply row grows only after the thinking row is full.
- Policies: real-time reaches full on both rows within the wait; strict shows the reply empty shortly after injection; offset keeps the revealed total within `revealOffsetCap` of the arrived total.
- Pause/jump: after ⌘. the revealed length is unchanged across a ~500 ms wait; after a second ⌘. it grows again; after ⌘⇧. it equals the arrived total.
- The gate exits 0 on success, 1 with a named reason on any failure; `package.json` lists `reveal_timing` once and parses.

### Command exit codes

- `npx tsx harness/shakeout/reveal_timing.ts` exits 0.
- `npm run typecheck` exits 0.
- `npm run lint` exits 0.

## observation contract

### Driving steps

- Launch Electron, bind pane 1, run one turn, set the slow rate and the policy under test, inject `ModelThinking` + `ModelReplyFragment` frames for the current turn through `handleEnvelope`, and read the two rows' `textContent` by their `data-stream-row` seq across waits.

### Expected state

- The revealed text behaves as each scenario's assertion states; the gate's verdict line names what held under each of the three.

## done criteria

A registered Electron gate drives the single-timeline ordering, the three policies, and pause/jump-to-live in the real app with injected live streams and a slow rate, asserts the revealed text, exits 0, typecheck and lint green.

## notes

- **Zero comments** beyond the SPDX header and one short purpose/steps header block, matching the other gates. Grep your diff for stray `//` past the header.
- Scope guard: the reveal-timing behaviours only. The store-changing keys are already covered by `reveal_keys.ts` — do not redo them. The reasoning-level end-to-end is a separate, later gate (the level is not yet wired through the resolver).
- Robustness is the whole point: assert empty-vs-growing, within-cap, frozen-vs-growing — never an exact length at an exact time. Use a slow rate (≈3 words/second) and `waitForExpression` with generous timeouts. If a scenario proves irreducibly flaky, STOP and report which one and why, rather than loosening it into a no-op assertion.
- `handleEnvelope` is a TS-private method; calling it inside a plain-string `win.evaluate` (as `reveal_keys.ts` does) is the sanctioned path and `tsc` does not see it. Match the frame payloads to the real `ModelThinking` / `ModelReplyFragment` shapes (`chunk`, `offset`, `eof`, `turn_index`, `step`).
- Do NOT run the full gate chain or the 3-version matrix; run your gate alone plus typecheck and lint, and report each exit code.

## self-review checklist

- [ ] Scope names verifiable properties: ordering, three policies, pause/jump — each asserted on revealed text.
- [ ] `context_files` names the injection pattern, the reveal seams, and the store.
- [ ] Emits honest (none new).
- [ ] Artifact contract gradable; the relative assertions are concrete and robust.
- [ ] Observation contract present; the gate drives the real reveal via injected frames.
- [ ] Scope held to timing; keys and reasoning-level e2e are separate.
