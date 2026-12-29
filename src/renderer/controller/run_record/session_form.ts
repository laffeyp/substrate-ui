// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What the person picks before a session opens: the model and its version, the login card,
// controls, bundle and folder. The login card also opens when the driver refuses a turn for want of
// a sign-in (sprint 725).

import { TranscriptRole } from "../record_view/record_types";
import { CliLoginPromptedBecause, Signal } from "../../vocabulary/signals.gen";
import type { Catalog } from "../catalog/catalog";
import type { TranscriptPort } from "../record_view/record_types";
import type { PaneView, ViewStore } from "../pane_view";
import type { SubstrateClient } from "../../transport/substrate_client";

export class SessionForm {
  constructor(
    private readonly store: ViewStore,
    private readonly client: SubstrateClient,
    private readonly port: TranscriptPort,
    private readonly catalog: Catalog,
  ) {}

  empty(): Pick<PaneView, "driverVersion"> {
    return { driverVersion: {} };
  }

  pickDriverVersion(driver: string, versionId: string | null): void {
    const next = { ...this.store.snapshot().driverVersion };
    if (versionId == null) delete next[driver];
    else next[driver] = versionId;
    this.store.patch({ driverVersion: next });
    this.store.emit(Signal.DRIVER_VERSION_PICKED, { driver, version: versionId });
  }

  pickDriver(name: string): void {
    if (this.store.snapshot().sessionId) return;
    const swept = this.store.snapshot().transcript.filter((row) => row.kind !== "AuthPrompt");
    this.store.patch({ driver: name, transcript: swept });
    this.store.emit(Signal.DRIVER_PICKED, { driver: name });
    if (this.catalog.cliLoginSupported.includes(name)) {
      this.maybeOpenAuthPrompt(name);
    }
  }

  private async maybeOpenAuthPrompt(cli: string): Promise<void> {
    try {
      const res = await this.client.fetchJson<{ authed: boolean | null }>(
        `/api/cli/${encodeURIComponent(cli)}/status`,
      );
      this.store.emit(Signal.CLI_STATUS_CHECKED, {
        driver: cli,
        authed: res.ok ? res.data.authed : null,
      });
      if (!res.ok) return;
      if (res.data.authed === false) this.openAuthPrompt(cli, CliLoginPromptedBecause.STATUS_CHECK);
    } catch {
      this.store.emit(Signal.CLI_STATUS_CHECKED, { driver: cli, authed: null });
    }
  }

  openAuthPrompt(cli: string, because: CliLoginPromptedBecause): void {
    this.port.append({
      seq: this.port.localSeq(),
      kind: "AuthPrompt",
      role: TranscriptRole.System,
      text: cli,
    });
    const paneId = this.store.paneId;
    if (paneId !== null)
      this.store.emit(Signal.CLI_LOGIN_PROMPTED, { pane_id: paneId, driver: cli, because });
  }

  offerSignInAfterRefusal(driver: string | null): void {
    if (!driver || this.store.snapshot().viewOnly) return;
    if (!this.catalog.cliLoginSupported.includes(driver)) return;
    this.openAuthPrompt(driver, CliLoginPromptedBecause.REFUSED);
  }

  pickControls(length: string | null, tone: string | null): void {
    if (this.store.snapshot().sessionId) return;
    this.store.patch({ length, tone });
    const paneId = this.store.paneId;
    if (paneId !== null) this.store.emit(Signal.CONTROLS_PICKED, { pane_id: paneId, length, tone });
  }

  pickBundle(slug: string | null): void {
    if (this.store.snapshot().sessionId) return;
    this.store.patch({ bundleSlug: slug });
    this.store.emit(Signal.BUNDLE_PICKED, { bundle: slug });
  }

  pickWorkspace(path: string | null): void {
    if (this.store.snapshot().sessionId) return;
    this.store.patch({ workspacePath: (path ?? "") || null });
  }
}
