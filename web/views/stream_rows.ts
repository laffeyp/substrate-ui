// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Meta's stream and its graph (sprint 288; plan PLAN-2026-11-04-shell-to-react-r5.md, D1, F333).
// Moved from reveal_component.ts's renderVals: the rows, the spans on the three lifelines, the
// connectors, each row's lane cells, and the side graph's lanes.
//
// F333: the component stripped `substrate.` from each kind and compared bare names ('TriggerFired',
// 'ProducerStarted'), which the lint rule against raw kind strings cannot see; the one comparison
// against the enum (`EnvelopeKind.RunFinalised`, "substrate.RunFinalised") never matched a stripped
// kind. Every comparison here is against the wire kind and `EnvelopeKind`; the stripped name is
// kept only as the row's `kind`, for display.

import { EnvelopeKind } from "../vocabulary/envelope_kinds.gen";

export interface RawEnvelope {
  seq: number;
  kind: string;
  t?: number;
  schema?: string;
  payload?: Record<string, unknown>;
  producer?: { kind?: string; instance?: string } | null;
}

export interface StreamRow {
  seq: number;
  /** The kind as it arrives, e.g. "substrate.TriggerFired". */
  rawKind: string;
  /** The kind as the stream writes it, without the `substrate.` prefix. */
  kind: string;
  t: number | null;
  schema: string;
  prod: string;
  producerInstance: string;
  gist: string;
  /** The lanes the row touches: m(odel), t(ool). */
  lanes: "mt" | "m" | "";
  /** The record's payload with the producer's kind and instance merged in, which the lanes read. */
  payload: Record<string, unknown>;
  /** The record's payload as it arrived, which the inspector shows (F328). */
  record: Record<string, unknown>;
}

export const str = (v: unknown): string => (typeof v === "string" ? v : "");
export const bareKind = (k: string): string =>
  k.startsWith("substrate.") ? k.slice("substrate.".length) : k;
export const isTurnEnd = (k: string) => k === EnvelopeKind.Returned || k === EnvelopeKind.Park;
/** A turn ends with `Returned` from the `return` producer (vocabulary v0.3); older records with
 *  `Park` from the `park` producer. */
export const isReturnProducer = (k: unknown) => k === "return" || k === "park";

/** Participant messages are bright; runtime plumbing grey (shown only at the `all` level). */
export const KIND_COLOR: Readonly<Record<string, string>> = {
  [EnvelopeKind.ToolCall]: "#a08fc9",
  [EnvelopeKind.ToolResult]: "#7fb3b8",
  [EnvelopeKind.UserMessage]: "#88b0d0",
  [EnvelopeKind.ModelReply]: "#88b0d0",
  [EnvelopeKind.FinalAnswer]: "#88b0d0",
  [EnvelopeKind.Park]: "#82a5c8",
  [EnvelopeKind.Returned]: "#82a5c8",
  [EnvelopeKind.SessionEnded]: "#88b0d0",
  [EnvelopeKind.TriggerFired]: "#62676f",
  [EnvelopeKind.ProducerStarted]: "#62676f",
  [EnvelopeKind.ProducerCompleted]: "#62676f",
  [EnvelopeKind.RunStarted]: "#62676f",
  [EnvelopeKind.RunFinalised]: "#62676f",
  [EnvelopeKind.TerminationMatched]: "#62676f",
  [EnvelopeKind.SessionStarted]: "#62676f",
  [EnvelopeKind.PromptFragment]: "#62676f",
  [EnvelopeKind.PromptComposed]: "#62676f",
  [EnvelopeKind.LanguageProfile]: "#62676f",
  [EnvelopeKind.LanguageDrift]: "#62676f",
};

/** Runtime plumbing: the rows the `app` level hides. Kept as its own set so a colour change cannot
 *  move a kind in or out of view. */
export const PLUMBING: ReadonlySet<string> = new Set([
  EnvelopeKind.TriggerFired,
  EnvelopeKind.ProducerStarted,
  EnvelopeKind.ProducerCompleted,
  EnvelopeKind.RunStarted,
  EnvelopeKind.RunFinalised,
  EnvelopeKind.TerminationMatched,
  EnvelopeKind.SessionStarted,
  EnvelopeKind.PromptFragment,
  EnvelopeKind.PromptComposed,
  EnvelopeKind.LanguageProfile,
  EnvelopeKind.LanguageDrift,
]);

const RUNTIME_KINDS: ReadonlySet<string> = new Set([
  EnvelopeKind.TriggerFired,
  EnvelopeKind.ProducerStarted,
  EnvelopeKind.ProducerCompleted,
  EnvelopeKind.RunStarted,
  EnvelopeKind.RunFinalised,
  EnvelopeKind.TerminationMatched,
  EnvelopeKind.UserMessage,
  EnvelopeKind.PromptFragment,
  EnvelopeKind.PromptComposed,
  EnvelopeKind.SessionStarted,
]);

/** The `prod` column. */
export function producerLabel(
  kind: string,
  producerKind: string,
  payload: Record<string, unknown>,
): string {
  if (RUNTIME_KINDS.has(kind)) return "runtime";
  if (kind === EnvelopeKind.ToolCall) return "model";
  if (kind === EnvelopeKind.ToolResult)
    return payload.tool ? `tool · ${str(payload.tool)}` : "tool";
  if (kind === EnvelopeKind.FinalAnswer || kind === EnvelopeKind.ModelReply) return "model";
  if (isTurnEnd(kind)) return "return";
  return producerKind || "runtime";
}

/** The row's gist, from the fields the envelope carries. */
export function envelopeGist(kind: string, payload: Record<string, unknown>): string {
  if (kind === EnvelopeKind.UserMessage)
    return String(payload.text || payload.assembled_prompt || "").slice(0, 160);
  if (kind === EnvelopeKind.ModelReply) return String(payload.text || "").slice(0, 160);
  if (kind === EnvelopeKind.FinalAnswer) return "turn done";
  if (kind === EnvelopeKind.ToolCall) {
    const tool = str(payload.tool) || "tool";
    const args = Array.isArray(payload.args)
      ? payload.args.join(" ")
      : payload.args
        ? String(payload.args)
        : "";
    return args ? `${tool} ${args}`.slice(0, 160) : tool;
  }
  if (kind === EnvelopeKind.ToolResult) {
    const ok = payload.ok !== false;
    const out = payload.output as unknown;
    const shaped = out as { stdout?: unknown; text?: unknown } | null;
    const tail = ok
      ? typeof out === "string"
        ? out.slice(0, 80)
        : shaped && (shaped.stdout || shaped.text)
          ? String(shaped.stdout || shaped.text).slice(0, 80)
          : "ok"
      : `err · ${str(payload.error) || "failed"}`;
    return `${ok ? "ok" : "err"} · ${tail}`;
  }
  if (kind === EnvelopeKind.TriggerFired) {
    const tid = String(payload.factory || payload.trigger_id || "trigger");
    return payload.starts ? `${tid} fired → ${str(payload.starts)}` : `${tid} fired`;
  }
  if (kind === EnvelopeKind.ProducerStarted || kind === EnvelopeKind.ProducerCompleted) {
    const producer = payload.producer as { kind?: unknown } | undefined;
    return String(payload.kind || (producer && producer.kind) || "producer");
  }
  if (kind === EnvelopeKind.Park)
    return `await ${str(payload.awaiting) || EnvelopeKind.UserMessage}`;
  if (kind === EnvelopeKind.Returned) return `returned · ${str(payload.reason)}`;
  if (kind === EnvelopeKind.SessionStarted)
    return `seed · driver ${str(payload.driver_model) || "?"}`;
  if (kind === EnvelopeKind.SessionEnded) return `end · ${str(payload.reason) || "server_end"}`;
  return "";
}

/** One envelope's row (sprint 724: the stream index adds a row per arriving envelope). */
export function streamRow(env: RawEnvelope): StreamRow {
  const raw = env.payload || {};
  // ProducerStarted and ProducerCompleted carry the producer on `payload.producer` (the wire); the
  // lanes read it as `payload.kind` and `payload.instance`.
  const fromPayload = raw.producer as { kind?: string; instance?: string } | undefined;
  const producerKind = env.producer?.kind || fromPayload?.kind || "";
  const producerInstance = env.producer?.instance || fromPayload?.instance || "";
  const payload: Record<string, unknown> = {
    ...raw,
    kind: producerKind || raw.kind,
    instance: producerInstance || raw.instance,
  };
  const kind = env.kind;
  return {
    seq: env.seq,
    rawKind: kind,
    kind: bareKind(kind),
    t: typeof env.t === "number" ? env.t : null,
    schema: env.schema || "",
    prod: producerLabel(kind, producerKind, raw),
    producerInstance,
    gist: envelopeGist(kind, raw),
    lanes:
      kind === EnvelopeKind.ToolCall || kind === EnvelopeKind.ToolResult
        ? "mt"
        : isTurnEnd(kind) ||
            (kind === EnvelopeKind.TriggerFired && isReturnProducer(payload.starts))
          ? ""
          : "m",
    payload,
    record: raw,
  };
}

export function streamRows(envs: readonly RawEnvelope[]): StreamRow[] {
  return envs.map(streamRow);
}

/** Find's text for a row: its kind, producer and gist, lowercased. */
export function findText(row: StreamRow): string {
  return (row.kind + " " + row.prod + " " + row.gist).toLowerCase();
}
