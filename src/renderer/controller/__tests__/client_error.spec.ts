// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The pane's client reads the server's error shape (src/renderer/transport/pane_port_client.ts;
// sprint 336, plan row F1, F331).
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";

(globalThis as unknown as { window: unknown }).window = { addEventListener: () => undefined };

interface Fetched {
  id: string;
  op: string;
}

const answering = (status: number, text: string) => ({
  onmessage: null as ((ev: { data: unknown }) => void) | null,
  postMessage(message: Fetched) {
    if (message.op === "fetch")
      queueMicrotask(() =>
        this.onmessage?.({ data: { id: message.id, ev: "response", status, text } }),
      );
  },
  addEventListener: () => undefined,
  close: () => undefined,
});

test("a refusal's message is the server's `error` field, not the raw JSON", async () => {
  const { ElectronSubstrateClient } = await import("../../transport/pane_port_client");
  const read = async (status: number, text: string, pane: number) => {
    const client = new ElectronSubstrateClient(pane);
    client.setPort(answering(status, text) as unknown as MessagePort);
    return client.fetchJson("/api/x");
  };
  assert.deepStrictEqual(await read(409, JSON.stringify({ error: "session is not running" }), 1), {
    ok: false,
    status: 409,
    failureClass: "http_error",
    detail: "session is not running",
  });
  assert.deepStrictEqual(
    await read(500, JSON.stringify({ failure_class: "model_error", detail: "no model" }), 2),
    { ok: false, status: 500, failureClass: "model_error", detail: "no model" },
  );
  assert.deepStrictEqual(await read(502, "Bad Gateway", 3), {
    ok: false,
    status: 502,
    failureClass: "http_error",
    detail: "Bad Gateway",
  });
});
