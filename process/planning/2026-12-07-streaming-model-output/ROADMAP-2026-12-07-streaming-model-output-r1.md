# Streaming model output — window side, roadmap r1

*2026-12-07. The substrate-ui half of the streaming-model-output work. The kernel side is done and committed in `../substrate` (the record now carries `ModelThinking` and `ModelReplyFragment` frames as a turn generates, for every driver; design and audit in `../substrate/process/planning/2026-12-07-streaming-model-output/PLAN-2026-12-07-streaming-model-output-r2.md`). This roadmap carries the window cards. Method: `../sdd-kit-3/AGENTS.md`. Supervisor-builder: the Supervisor composes and grades; each builder is a fresh Sonnet given only `../sdd-kit-3/AGENTS.md` plus its card and context. Every builder writes zero comments and zero new docstrings. Cards in `../sprints/2026-12-07-streaming-model-output/`.*

## Goal

The window reveals the model's reasoning and reply as the record's frames arrive, paced by a rate the viewer sets. The record carries the frames already; the window accumulates them, meters the reveal, and puts the rate in the settings panel. The display rate stays in `web/app/state/settings.ts` (per-window `localStorage`, never sent to the server or the record).

## Prerequisite, done

The generated `web/vm/envelope_kinds.gen.ts` was regenerated from the kernel so it carries `ModelReplyFragment` (it already carried `ModelThinking`). That addition makes `session_controller.ts`'s exhaustive `KIND_DISPOSITION` map incomplete until U1 classifies the kind, so the regenerated file is not committed on its own; it lands with U1.

## The cards

| # | Card | Files | Depends on | What it lands |
|---|---|---|---|---|
| 01 | U1 — accumulate `ModelReplyFragment` | `web/vm/session_controller.ts` (+ the regenerated `web/vm/envelope_kinds.gen.ts`) and a `web/*/__tests__` spec | kernel side (committed) | Classify `ModelReplyFragment` `rendered` in `KIND_DISPOSITION`; fold its `chunk` deltas into the reply row by `turn:step`, as the `ModelThinking` case (≈1948) folds thinking; reconcile the row to the terminal `ModelReply.text` when it lands. |
| 02 | U2 — the metered reveal | `web/reveal/transcript/` (`ModelReply.tsx`, `ThinkingCard.tsx`, a reveal helper) and a spec | U1 | A reveal cursor between the accumulated buffer and the rendered text: show a prefix that advances at a rate and step unit, capped at what has arrived. Instant = jump to end; as-it-arrives = track the buffer; slow = drip. UI-touching: include the design canon. |
| 03 | U3 — the display-rate dial | `web/app/state/settings.ts`, `web/app/Dialogs.tsx` and a spec | U2 | A streaming-rate control and a separate thinking rate in the settings panel, persisted in `localStorage`, never sent to the server. UI-touching: include the design canon. |

## Done

The window shows a model's reply and reasoning appearing as they generate, at the dialed rate, for an Ollama turn and a harness turn, with the rate set in settings and never written to the record.

## References

- Kernel design and audit: `../substrate/process/planning/2026-12-07-streaming-model-output/PLAN-2026-12-07-streaming-model-output-r2.md`.
- Seams: `web/vm/session_controller.ts` (`KIND_DISPOSITION` ≈70, `ModelThinking` fold ≈1948, `ModelReply` ≈1939, `ToolProgress` fold ≈2047), `web/reveal/transcript/ModelReply.tsx`, `ThinkingCard.tsx`, `ProgressStream.tsx`, `web/app/state/settings.ts`.
- Build: `npm run typecheck`, `npm run test:unit`, `npm run lint`, `npm run build`.
