// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the controller reads from the daemon's answers: their shapes, and the parse of each into the view model.

import type { AssayArm, AssayReport, AssayRow, ProducerNode, SessionRow, TopologyGraph, TriggerEdge } from "../types";

/** ACK shape POST /api/session returns; only fields the controller reads. */
export interface OpenSessionAck {
  session_id: string;
  name?: string | null;
  bundle?: string | null;
  workspace?: string | null;
  workspace_shape?: string | null;
  driver_params?: Record<string, unknown> | null;
  length?: string | null;
  tone?: string | null;
  handoff?: string | null;
}

export interface ModelsRoster {
  models: string[];
  default: string;
  cli?: string[];
  cli_login_supported?: string[];
  cli_versions?: Record<string, {
    families: { id: string; label: string; default_pin: string | null; pins: { id: string; label: string }[] }[];
    default_family: string | null;
  }>;
  reasoning_levels?: Record<string, { levels: string[]; default: string | null; can_disable: boolean }>;
  ollama_cloud?: string[];
  ollama_local?: string[];
  testing?: string[];
}

export interface SessionBuckets {
  live: RawSession[];
  parked: RawSession[];
  interrupted: RawSession[];
  ended: RawSession[];
}

export interface RawSession {
  session_id: string;
  name?: string | null;
  driver?: string | null;
  workspace?: string | null;
  workspace_shape?: string | null;
  created_at?: number | null;
}

export interface RecentWorkspaceRow {
  path: string;
  shape: string;
}

export interface RawBundleRow {
  name: string;
  description?: string | null;
  slot_count?: number | null;
}

export function rowFrom(s: RawSession, status: SessionRow["status"]): SessionRow {
  const short = (s.session_id ?? "").slice(0, 12);
  return {
    sessionId: s.session_id ?? "",
    name: s.name ?? (short ? `${short}…` : "session"),
    driver: s.driver ?? "?",
    status,
    workspacePath: s.workspace ?? null,
    workspaceShape: s.workspace_shape ?? null,
    createdAt: typeof s.created_at === "number" ? s.created_at : 0,
  };
}

// The assay endpoints send substrate's field names (daemon/runs/routes_records.py `_assays_index`, `_assay_report`).
export function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

export function assayRowFrom(r: Record<string, unknown>): AssayRow {
  return {
    name: str(r.name) ?? "",
    fingerprint: str(r.fingerprint),
    strongModel: str(r.strong_model),
    weakModels: strs(r.weak_models),
    margin: num(r.margin),
    trials: num(r.trials),
    nCells: num(r.n_cells) ?? 0,
    arms: strs(r.arms),
  };
}

function assayArmFrom(a: Record<string, unknown>): AssayArm {
  const counts: Record<string, number> = {};
  if (isRecord(a.verdict_counts)) for (const [k, v] of Object.entries(a.verdict_counts)) { const n = num(v); if (n !== null) counts[k] = n; }
  return {
    arm: str(a.arm) ?? "",
    role: str(a.role) ?? "",
    nCases: num(a.n_cases) ?? 0,
    passes: num(a.passes) ?? 0,
    passRate: num(a.pass_rate) ?? 0,
    passAt1: num(a.pass_at_1) ?? 0,
    complete: a.complete === true,
    deltaPassK: num(a.delta_pass_k),
    ciLow: num(a.ci_low),
    ciHigh: num(a.ci_high),
    equivalence: str(a.equivalence),
    fdrSignificant: typeof a.fdr_significant === "boolean" ? a.fdr_significant : null,
    completionTokens: num(a.completion_tokens) ?? 0,
    elapsedMs: num(a.elapsed_ms) ?? 0,
    modelCalls: num(a.model_calls) ?? 0,
    verdictCounts: counts,
  };
}

export function assayReportFrom(d: Record<string, unknown>): AssayReport {
  const report = isRecord(d.report) ? d.report : {};
  const meta = isRecord(d.meta) ? d.meta : {};
  const check = isRecord(report.control_check) ? report.control_check : {};
  const unpub = Array.isArray(report.unpublishable) ? report.unpublishable.filter(isRecord) : [];
  return {
    name: str(d.name) ?? "",
    suite: str(report.suite) ?? "",
    primaryMetric: str(report.primary_metric) ?? "",
    nullRule: str(report.null_rule) ?? "",
    controlCheck: { state: str(check.state) ?? "", detail: str(check.detail) ?? "" },
    controlArm: str(report.control_arm),
    unpublishable: unpub.map((row) => ({ arm: str(row.arm) ?? "", gradedRate: num(row.graded_rate) ?? 0, threshold: num(row.threshold) ?? 0, reason: str(row.reason) ?? "" })),
    provenance: str(meta._provenance),
    margin: num(meta.margin),
    arms: (Array.isArray(report.arms) ? report.arms.filter(isRecord) : []).map(assayArmFrom),
  };
}

export function rosterFrom(data: ModelsRoster) {
  // `deterministic` is a dev/CI stand-in with no reasoning ability;
  // it does not belong in a user-facing driver picker. It stays
  // available server-side for harness pins (?driver=deterministic).
  const rawModels = Array.isArray(data.models) ? data.models : [];
  const roster = rawModels.filter((m) => m !== "deterministic");
  const rawDefault = typeof data.default === "string" ? data.default : null;
  const defaultDriver = rawDefault === "deterministic" ? (roster[0] ?? null) : rawDefault;
  // Grouped roster for the sectioned picker. The server returns cli / ollama_cloud /
  // ollama_local / testing arrays alongside the flat `models` list. Groups render as
  // headers in the dropdown; empty groups drop out. `driverRoster` stays flat for
  // pickDriver and other consumers that expect a bare list.
  const cli = Array.isArray(data.cli) ? data.cli : [];
  const cliLoginSupported = Array.isArray(data.cli_login_supported)
    ? data.cli_login_supported : cli;
  const ollamaCloud = Array.isArray(data.ollama_cloud) ? data.ollama_cloud : [];
  const ollamaLocal = Array.isArray(data.ollama_local) ? data.ollama_local : [];
  const driverGroups = [
    { label: "cli agents", entries: cli },
    { label: "ollama · cloud", entries: ollamaCloud },
    { label: "ollama · local", entries: ollamaLocal },
  ].filter((grp) => grp.entries.length > 0);
  // Per-CLI curated version catalog. Only CLIs installed
  // on this box (and thus present in `cli`) appear here.
  const cliVersions = (data.cli_versions && typeof data.cli_versions === "object")
    ? data.cli_versions
    : null;
  const reasoningLevels = (data.reasoning_levels && typeof data.reasoning_levels === "object")
    ? data.reasoning_levels
    : {};
  return { roster, defaultDriver, driverGroups, cliLoginSupported, cliVersions, reasoningLevels };
}

export function topologyGraphFrom(raw: Record<string, unknown>): TopologyGraph {
  const producersRaw = Array.isArray((raw as { producers?: unknown[] }).producers)
    ? ((raw as { producers: unknown[] }).producers) : [];
  const triggersRaw = Array.isArray((raw as { triggers?: unknown[] }).triggers)
    ? ((raw as { triggers: unknown[] }).triggers) : [];
  const producers: ProducerNode[] = producersRaw.map((p) => {
    const row = p as { kind?: string; emits?: string[]; initial?: boolean; is_initial?: boolean; deterministic?: boolean };
    return {
      kind: String(row.kind ?? "?"),
      emits: Array.isArray(row.emits) ? row.emits.map((e) => String(e)) : [],
      // The server sends `is_initial`; `initial` is also accepted.
      initial: !!(row.is_initial ?? row.initial),
      deterministic: !!row.deterministic,
    };
  });
  const triggers: TriggerEdge[] = triggersRaw.map((t, idx) => {
    const row = t as { id?: string; on?: string | string[]; on_kind?: string; kind?: string; starts?: string; policy?: string };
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
  const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {});
  const baseline = obj((raw as { baseline?: unknown }).baseline);
  const config = obj((raw as { config?: unknown }).config);
  return { producers, triggers, views, termination, routes, outside, exports, baseline, config };
}
