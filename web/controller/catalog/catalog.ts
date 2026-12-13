// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The controller's reads of the daemon's catalogs: drivers, sessions, topology, assays, workspaces
// and bundles.

import { Signal, WorkspaceAddedOutcome } from "../../vocabulary/signals.gen";
import type { PaneView, ViewStore } from "../pane_view";
import type { SubstrateClient } from "../../transport/substrate_client";
import { assayReportFrom, assayRowFrom, isRecord, rosterFrom, rowFrom } from "./catalog_wire";
import type {
  AssayReport,
  AssayRow,
  BundleRow,
  ModelsRoster,
  RawBundleRow,
  RawSession,
  RecentWorkspaceRow,
  SessionBuckets,
  SessionRow,
  WorkspaceRow,
} from "./catalog_wire";

export class Catalog {
  /** The subset of driverGroups.cli that the AuthPromptCard supports (the server sends
   *  cli_login_supported). pickDriver opens the card only for names in this list. */
  cliLoginSupported: string[] = [];

  constructor(
    private readonly store: ViewStore,
    private readonly client: SubstrateClient,
  ) {}

  empty(): Pick<
    PaneView,
    | "driverRoster"
    | "driverDefault"
    | "driverGroups"
    | "cliVersions"
    | "reasoningLevels"
    | "liveSessions"
    | "recentWorkspaces"
    | "bundleRoster"
  > {
    return {
      driverRoster: [],
      driverDefault: null,
      driverGroups: [],
      cliVersions: null,
      reasoningLevels: {},
      liveSessions: [],
      recentWorkspaces: [],
      bundleRoster: [],
    };
  }

  async loadDriverRoster(): Promise<void> {
    const result = await this.client.fetchJson<ModelsRoster>("/api/models");
    if (!result.ok) {
      this.store.patch({ lastError: `driver_roster: ${result.detail}` });
      return;
    }
    const { roster, defaultDriver, driverGroups, cliLoginSupported, cliVersions, reasoningLevels } =
      rosterFrom(result.data);
    this.cliLoginSupported = cliLoginSupported;
    this.store.patch({
      driverRoster: roster,
      driverDefault: defaultDriver,
      driverGroups,
      cliVersions,
      reasoningLevels,
    });
    this.store.emit(Signal.DRIVER_ROSTER_LOADED, { count: roster.length, default: defaultDriver });
  }

  async loadLiveSessions(): Promise<void> {
    const result = await this.client.fetchJson<SessionBuckets>("/api/session");
    if (!result.ok) {
      this.store.patch({ lastError: `sessions: ${result.detail}` });
      return;
    }
    const rows: SessionRow[] = [];
    for (const s of result.data.live ?? []) rows.push(rowFrom(s, "live"));
    for (const s of result.data.parked ?? []) rows.push(rowFrom(s, "parked"));
    for (const s of result.data.interrupted ?? []) rows.push(rowFrom(s, "interrupted"));
    for (const s of result.data.ended ?? []) rows.push(rowFrom(s, "ended"));
    this.store.patch({ liveSessions: rows });
    this.store.emit(Signal.SESSIONS_LOADED, { count: rows.length });
  }

  /** The machine's assays, from /api/assays. Returned to the page that asked; the listing is the
   * machine's, not this pane's, so it is not kept in the snapshot. */
  async loadAssays(): Promise<AssayRow[]> {
    const result = await this.client.fetchJson<unknown[]>("/api/assays");
    if (!result.ok) {
      this.store.patch({ lastError: `assays: ${result.detail}` });
      return [];
    }
    const rows = (Array.isArray(result.data) ? result.data : []).filter(isRecord).map(assayRowFrom);
    this.store.emit(Signal.ASSAYS_LOADED, { count: rows.length });
    return rows;
  }

  /** One assay's report, from /api/assay/<name>; null when the server has none by that name. */
  async loadAssayReport(name: string): Promise<AssayReport | null> {
    const result = await this.client.fetchJson<Record<string, unknown>>(
      `/api/assay/${encodeURIComponent(name)}`,
    );
    if (!result.ok) {
      this.store.patch({ lastError: `assay ${name}: ${result.detail}` });
      return null;
    }
    const report = assayReportFrom(result.data);
    this.store.emit(Signal.ASSAY_REPORT_LOADED, { name: report.name, arms: report.arms.length });
    return report;
  }

  async loadRecentWorkspaces(): Promise<void> {
    const result = await this.client.fetchJson<RecentWorkspaceRow[]>("/api/workspaces");
    if (!result.ok) {
      // /api/workspaces is optional on the server side; a 404 leaves the
      // recentWorkspaces empty rather than surfacing an error.
      return;
    }
    const rows: WorkspaceRow[] = Array.isArray(result.data)
      ? result.data
          .filter((r): r is RecentWorkspaceRow => !!r && typeof r.path === "string")
          .map((r) => ({ path: r.path, shape: r.shape ?? "flat" }))
      : [];
    this.store.patch({ recentWorkspaces: rows });
    this.store.emit(Signal.WORKSPACES_LOADED, { count: rows.length });
  }

  /** POST /api/workspaces {path}. Server appends the path
   *  to ~/.substrate/recent-workspaces.json (LRU, dedup) after classifying
   *  its shape. Response carries the fresh workspace list, which this
   *  patches into snapshot.recentWorkspaces on success. */
  async addWorkspace(path: string): Promise<void> {
    const result = await this.client.fetchJson<{
      ok: boolean;
      workspaces?: RecentWorkspaceRow[];
    }>(
      // The client encodes the body; a body encoded here as well reaches the server as a JSON
      // string, which it refuses (400).
      "/api/workspaces",
      { method: "POST", body: { path } },
    );
    const added = result.ok && !!result.data?.ok;
    const paneId = this.store.paneId;
    if (paneId !== null)
      this.store.emit(Signal.WORKSPACE_ADDED, {
        pane_id: paneId,
        outcome: added ? WorkspaceAddedOutcome.ADDED : WorkspaceAddedOutcome.REFUSED,
      });
    if (!added) return;
    const rows: WorkspaceRow[] = Array.isArray(result.data.workspaces)
      ? result.data.workspaces
          .filter((r): r is RecentWorkspaceRow => !!r && typeof r.path === "string")
          .map((r) => ({ path: r.path, shape: r.shape ?? "flat" }))
      : [];
    this.store.patch({ recentWorkspaces: rows });
  }

  /** GET /api/sessions/by-workspace?path=&offset=&limit=.
   *  Newest-first paginated session list for one workspace. Returns
   *  {rows: SessionRow[], total, offset, limit}. Does not touch
   *  Snapshot; the caller owns pagination state. */
  async loadSessionsByWorkspace(
    workspacePath: string,
    offset: number,
    limit: number,
  ): Promise<{ rows: SessionRow[]; total: number; offset: number; limit: number }> {
    const url =
      `/api/sessions/by-workspace?path=${encodeURIComponent(workspacePath)}` +
      `&offset=${offset}&limit=${limit}`;
    return this.fetchPaged(url, offset, limit);
  }

  private async fetchPaged(
    url: string,
    offset: number,
    limit: number,
  ): Promise<{ rows: SessionRow[]; total: number; offset: number; limit: number }> {
    const result = await this.client.fetchJson<{
      rows: RawSession[];
      total: number;
      offset: number;
      limit: number;
    }>(url);
    if (!result.ok) return { rows: [], total: 0, offset, limit };
    const raw = result.data;
    const rows = Array.isArray(raw.rows)
      ? raw.rows.map((s) =>
          rowFrom(s, (s as unknown as { status?: SessionRow["status"] }).status ?? "ended"),
        )
      : [];
    return { rows, total: raw.total ?? 0, offset: raw.offset ?? offset, limit: raw.limit ?? limit };
  }

  async loadBundleRoster(): Promise<void> {
    const result = await this.client.fetchJson<RawBundleRow[]>("/api/bundles");
    if (!result.ok) {
      this.store.patch({ lastError: `bundle_roster: ${result.detail}` });
      return;
    }
    const raw = Array.isArray(result.data) ? result.data : [];
    const rows: BundleRow[] = raw
      .filter((r): r is RawBundleRow => !!r && typeof r.name === "string")
      .map((r) => ({
        name: r.name,
        description: typeof r.description === "string" ? r.description : "",
        slotCount: typeof r.slot_count === "number" ? r.slot_count : 0,
      }));
    this.store.patch({ bundleRoster: rows });
    this.store.emit(Signal.BUNDLE_ROSTER_LOADED, { count: rows.length });
  }
}
