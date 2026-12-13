// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The kernel's views of a session's record: the language view's fetch and the topology graph.

import { Signal } from "../../vocabulary/signals.gen";
import type { PaneView, ViewStore } from "../pane_view";
import type { SubstrateClient } from "../../transport/substrate_client";
import { topologyGraphFrom } from "./projection_types";
import type { LanguageView } from "./projection_types";

export class KernelProjections {
  private languageTimer: ReturnType<typeof setTimeout> | null = null;
  private languageRequest = 0;

  constructor(
    private readonly store: ViewStore,
    private readonly client: SubstrateClient,
  ) {}

  reset(): Pick<PaneView, "language" | "languageOff" | "languageClearedSeq" | "languageOpenTick"> {
    return { language: null, languageOff: false, languageClearedSeq: -1, languageOpenTick: 0 };
  }

  empty(): Pick<
    PaneView,
    "language" | "languageOff" | "languageClearedSeq" | "languageOpenTick" | "topologyGraph"
  > {
    return { ...this.reset(), topologyGraph: null };
  }

  dispose(): void {
    if (this.languageTimer) {
      clearTimeout(this.languageTimer);
      this.languageTimer = null;
    }
  }

  refreshLanguage(): void {
    if (this.languageTimer) clearTimeout(this.languageTimer);
    this.languageTimer = setTimeout(() => {
      this.languageTimer = null;
      void this.loadLanguage();
    }, 200);
  }

  private async loadLanguage(): Promise<void> {
    const sessionId = this.store.snapshot().sessionId;
    if (!sessionId) return;
    const request = ++this.languageRequest;
    const result = await this.client.fetchJson<LanguageView>(
      `/api/session/${encodeURIComponent(sessionId)}/language`,
    );
    if (request !== this.languageRequest) return;
    if (!result.ok || this.store.snapshot().sessionId !== sessionId || !result.data) return;
    this.store.patch({ language: result.data });
  }

  async loadTopologyGraph(recordName: string): Promise<void> {
    if (!recordName) return;
    const result = await this.client.fetchJson<Record<string, unknown>>(
      `/api/records/${encodeURIComponent(recordName)}/topology_graph`,
    );
    if (!result.ok) {
      return;
    }
    const graph = topologyGraphFrom(result.data ?? {});
    this.store.patch({ topologyGraph: graph });
    this.store.emit(Signal.TOPOLOGY_LOADED, {
      producer_count: graph.producers.length,
      trigger_count: graph.triggers.length,
    });
  }
}
