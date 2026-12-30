// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the controller reads from the daemon's answers: their shapes, and the parse of each into the
// view model.

export interface CliVersionTree {
  families: {
    id: string;
    label: string;
    default_pin: string | null;
    pins: { id: string; label: string }[];
  }[];
  default_family: string | null;
  reasoning?: Record<string, string[]>;
  default_reasoning?: Record<string, string>;
  unread?: string | null;
}

export interface ModelsRoster {
  models: string[];
  default: string;
  cli?: string[];
  cli_login_supported?: string[];
  cli_versions?: Record<string, CliVersionTree>;
  reasoning_levels?: Record<
    string,
    { levels: string[]; default: string | null; can_disable: boolean }
  >;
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

export function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const strs = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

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
  if (isRecord(a.verdict_counts))
    for (const [k, v] of Object.entries(a.verdict_counts)) {
      const n = num(v);
      if (n !== null) counts[k] = n;
    }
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
    unpublishable: unpub.map((row) => ({
      arm: str(row.arm) ?? "",
      gradedRate: num(row.graded_rate) ?? 0,
      threshold: num(row.threshold) ?? 0,
      reason: str(row.reason) ?? "",
    })),
    provenance: str(meta._provenance),
    margin: num(meta.margin),
    arms: (Array.isArray(report.arms) ? report.arms.filter(isRecord) : []).map(assayArmFrom),
  };
}

export function rosterFrom(data: ModelsRoster) {
  const rawModels = Array.isArray(data.models) ? data.models : [];
  const roster = rawModels.filter((m) => m !== "deterministic");
  const rawDefault = typeof data.default === "string" ? data.default : null;
  const defaultDriver = rawDefault === "deterministic" ? (roster[0] ?? null) : rawDefault;
  const cli = Array.isArray(data.cli) ? data.cli : [];
  const cliLoginSupported = Array.isArray(data.cli_login_supported)
    ? data.cli_login_supported
    : cli;
  const ollamaCloud = Array.isArray(data.ollama_cloud) ? data.ollama_cloud : [];
  const ollamaLocal = Array.isArray(data.ollama_local) ? data.ollama_local : [];
  const driverGroups = [
    { label: "cli agents", entries: cli },
    { label: "ollama · cloud", entries: ollamaCloud },
    { label: "ollama · local", entries: ollamaLocal },
  ].filter((grp) => grp.entries.length > 0);
  const cliVersions =
    data.cli_versions && typeof data.cli_versions === "object" ? data.cli_versions : null;
  const reasoningLevels =
    data.reasoning_levels && typeof data.reasoning_levels === "object" ? data.reasoning_levels : {};
  return { roster, defaultDriver, driverGroups, cliLoginSupported, cliVersions, reasoningLevels };
}

export interface SessionRow {
  sessionId: string;
  name: string;
  driver: string;
  status: "live" | "parked" | "interrupted" | "ended";
  workspacePath: string | null;
  workspaceShape: string | null;
  createdAt: number;
}

export interface WorkspaceRow {
  path: string;
  shape: string;
}

export interface AssayRow {
  name: string;
  fingerprint: string | null;
  strongModel: string | null;
  weakModels: string[];
  margin: number | null;
  trials: number | null;
  nCells: number;
  arms: string[];
}

export interface AssayArm {
  arm: string;
  role: string;
  nCases: number;
  passes: number;
  passRate: number;
  passAt1: number;
  complete: boolean;
  deltaPassK: number | null;
  ciLow: number | null;
  ciHigh: number | null;
  equivalence: string | null;
  fdrSignificant: boolean | null;
  completionTokens: number;
  elapsedMs: number;
  modelCalls: number;
  verdictCounts: Record<string, number>;
}

export interface AssayReport {
  name: string;
  suite: string;
  primaryMetric: string;
  nullRule: string;
  controlCheck: { state: string; detail: string };
  controlArm: string | null;
  unpublishable: { arm: string; gradedRate: number; threshold: number; reason: string }[];
  provenance: string | null;
  margin: number | null;
  arms: AssayArm[];
}

export interface BundleRow {
  name: string;
  description: string;
  slotCount: number;
}
