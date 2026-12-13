// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

export interface ProducerNode {
  kind: string;
  emits: string[];
  initial: boolean;
  deterministic: boolean;
}

export interface TriggerEdge {
  id: string;
  onKind: string;
  on: string[];
  starts: string;
  policy: string;
}

export interface RouteEdge {
  id: string;
  slot: string;
}

export interface TopologyGraph {
  producers: ProducerNode[];
  triggers: TriggerEdge[];
  views: string[];
  termination: string[];
  routes: RouteEdge[];
  outside: string[];
  exports: string[];
  baseline: Record<string, unknown>;
  config: Record<string, unknown>;
}

export interface LanguagePoint {
  seq: number;
  turn: number;
  value: number;
  window: number | null;
  deviation: number | null;
}

export interface LanguageLane {
  warmup_span: number | null;
  warmup_end_seq: number | null;
  mean: number | null;
  sd: number | null;
  points: LanguagePoint[];
}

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
