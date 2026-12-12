// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

/** One producer node inside the topology graph. */
export interface ProducerNode {
  kind: string;
  emits: string[];
  initial: boolean;
  deterministic: boolean;
}

/** One trigger edge inside the topology graph. */
export interface TriggerEdge {
  id: string;
  onKind: string;
  /** The subscribed event kinds, one per entry (`onKind` joins them). */
  on: string[];
  starts: string;
  /** PerEvent or Once. */
  policy: string;
}

/** One route: it stages an event's data into a named slot. */
export interface RouteEdge {
  id: string;
  slot: string;
}

/** The topology graph the reveal-view structure lens renders. */
export interface TopologyGraph {
  producers: ProducerNode[];
  triggers: TriggerEdge[];
  /** The record's View names, and its termination policy, as the RunStarted manifest gives them. */
  views: string[];
  termination: string[];
  routes: RouteEdge[];
  /** Kinds written into the record from outside the topology (UI sprint 138, server
   * `_topology_graph`). */
  outside: string[];
  exports: string[];
  baseline: Record<string, unknown>;
  config: Record<string, unknown>;
}

/** UI sprint 169: one point of a watched measure's series (kernel `app.language_view`). */
export interface LanguagePoint {
  seq: number;
  turn: number;
  value: number;
  window: number | null;
  /** The value in standard deviations of the detector's warm-up; null before the warm-up ends. */
  deviation: number | null;
}

export interface LanguageLane {
  warmup_span: number | null;
  warmup_end_seq: number | null;
  mean: number | null;
  sd: number | null;
  points: LanguagePoint[];
}

/** A `substrate language` line (kernel `language_lines`); only the fields the lens reads. */
export interface LanguageLine {
  seq: number;
  stream: string;
  turn?: number;
  pairing?: string;
  values: Record<string, unknown>;
}

export interface LanguageView {
  lines: LanguageLine[];
  lanes: Record<string, Record<string, LanguageLane>>;
  shifts: {
    seq: number;
    turn: number;
    stream: string;
    measure: string;
    direction: string;
    source_seq: number;
  }[];
  changes: { seq: number; turn: number; field: string; old: string; new: string }[];
  warmup?: number;
  last_seq: number;
}

export function topologyGraphFrom(raw: Record<string, unknown>): TopologyGraph {
  const producersRaw = Array.isArray((raw as { producers?: unknown[] }).producers)
    ? (raw as { producers: unknown[] }).producers
    : [];
  const triggersRaw = Array.isArray((raw as { triggers?: unknown[] }).triggers)
    ? (raw as { triggers: unknown[] }).triggers
    : [];
  const producers: ProducerNode[] = producersRaw.map((p) => {
    const row = p as {
      kind?: string;
      emits?: string[];
      initial?: boolean;
      is_initial?: boolean;
      deterministic?: boolean;
    };
    return {
      kind: String(row.kind ?? "?"),
      emits: Array.isArray(row.emits) ? row.emits.map((e) => String(e)) : [],
      // The server sends `is_initial`; `initial` is also accepted.
      initial: !!(row.is_initial ?? row.initial),
      deterministic: !!row.deterministic,
    };
  });
  const triggers: TriggerEdge[] = triggersRaw.map((t, idx) => {
    const row = t as {
      id?: string;
      on?: string | string[];
      on_kind?: string;
      kind?: string;
      starts?: string;
      policy?: string;
    };
    // The server sends `on` as an array of event kinds (`["substrate.RunStarted"]`);
    // a scalar `on_kind` is also accepted.
    let onKind: string;
    if (Array.isArray(row.on)) onKind = row.on.join(", ");
    else if (typeof row.on === "string") onKind = row.on;
    else if (typeof row.on_kind === "string") onKind = row.on_kind;
    else onKind = String(row.kind ?? "?");
    return {
      id: String(row.id ?? `trigger_${idx}`),
      onKind,
      on: Array.isArray(row.on) ? row.on.map((k) => String(k)) : onKind.split(", ").filter(Boolean),
      starts: String(row.starts ?? "?"),
      policy: String(row.policy ?? ""),
    };
  });
  const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x)) : []);
  const views = strings((raw as { views?: unknown }).views);
  const termination = strings((raw as { termination?: unknown }).termination);
  const routesRaw = (raw as { routes?: unknown }).routes;
  const routes = (Array.isArray(routesRaw) ? routesRaw : []).map((r) => {
    const row = r as { id?: string; slot?: string };
    return { id: String(row.id ?? "?"), slot: String(row.slot ?? "?") };
  });
  const outside = strings((raw as { outside?: unknown }).outside);
  const exports = strings((raw as { exports?: unknown }).exports);
  const obj = (v: unknown): Record<string, unknown> =>
    v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  const baseline = obj((raw as { baseline?: unknown }).baseline);
  const config = obj((raw as { config?: unknown }).config);
  return { producers, triggers, views, termination, routes, outside, exports, baseline, config };
}
