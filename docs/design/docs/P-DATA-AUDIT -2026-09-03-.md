# P-DATA — real-record fixtures + shape audit (2026-09-03)

*Closes the P-DATA deferral. Fixtures copied verbatim from substrate-ui/runs/ into fixtures/ (and mirrored here). Audit below is generated from the fixture bytes, not from memory.*

## Fixtures shipped
demo_delegate (+ manifest), demo_delegate_child, demo_failed, demo_paused, demo_solo_chat — events-000001.open.jsonl each.

## The real envelope (every event)
`{crc, kind, payload, producer: {instance, kind, parent} | null, schema: "Kind@1", seq, t}`

## Kinds observed (counts across 5 records)
substrate.RunStarted 5 · substrate.TriggerFired 13 · substrate.ProducerStarted 13 · substrate.ProducerCompleted 8 · ToolCall 4 · ToolResult 4 · FinalAnswer 2 · substrate.TerminationMatched 4 · substrate.RunFinalised 4 · Ping 1 · Message 1

## Payload shapes (exact keys)
- RunStarted: baseline, config, run_id, topology (topology carries producer_kinds with JSON schemas, triggers with firing_policy/id/starts/subscription, policies, routes, views)
- TriggerFired: factory, firing_key, input_sha256, instance, resolved_input, trigger_id
- ProducerStarted/Completed: producer {instance, kind, parent}
- ToolCall: args, call_id, step, tool · ToolResult: call_id, error, ok, output, step, tool
- FinalAnswer: steps, text · TerminationMatched: decision, policy · RunFinalised: error, reason, seq, view

## Verdict vs Prototype v6
1. **Envelope and lifecycle: prototype matches.** Stream rows (kind + producer + summary), TriggerFired shown by trigger_id, ProducerStarted/Completed pairs, inspect fields (ok/tool/call_id/step) — all real keys.
2. **Producer kinds are per-topology** (model, tool, pinger, assistant in fixtures) — confirms the D-lane decision: lanes derive from RunStarted.topology.producer_kinds, never hardcoded. The prototype's derived-lanes model is correct; its mock lane names must be read as topology-supplied.
3. **Delegate fold-back confirmed**: ToolResult.output = {answer, child_root (path to child .record), steps} — the UI's "child opens from the fold-back line" is exactly child_root.
4. **Two honest gaps, both KNOWN-PENDING (not lies):** (a) UserMessage / Park / SessionEnded / Translated are session-topology document kinds — the fixtures predate the session topology, so they appear in no fixture yet; they remain spec-sourced. (b) TerminationMatched + RunFinalised(error, reason) are NOT yet rendered in the prototype stream — the finalization tail should render as two quiet rows; RunFinalised.reason/error is also the real carrier for the failed-record state (demo_failed shows it).
5. **Ping/Message** (demo_solo_chat, pinger/assistant): confirms arbitrary document kinds flow through — the stream renderer must not enumerate kinds.

## Action for wiring
Render TerminationMatched/RunFinalised rows; treat RunFinalised.reason as the failed badge source; keep lanes topology-derived. Everything else wires as-is.
