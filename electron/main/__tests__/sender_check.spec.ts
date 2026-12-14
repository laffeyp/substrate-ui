// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Which IPC messages main acts on, and which of a window's records wait for the server's.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { createRequire } from "node:module";

const load = createRequire(__filename);
const { trustedSender } = load("../sender_check.ts") as {
  trustedSender: (
    event: unknown,
    win: unknown,
    known: Map<number, unknown>,
    port: number | null,
  ) => unknown;
};
const { pairedWithServer } = load("../invariants/server_pairing.ts") as {
  pairedWithServer: (record: { process: string; name: string }) => boolean;
};

const PORT = 4321;
const page = { processId: 7, routingId: 1, url: `http://127.0.0.1:${PORT}/?electron=1` };

function windowShowing(frame: typeof page, id = 1) {
  const webContents = { mainFrame: frame };
  return { id, webContents, isDestroyed: () => false };
}

void test("a message from a created window's main frame is acted on for that window", () => {
  const win = windowShowing(page);
  assert.strictEqual(
    trustedSender({ sender: win.webContents, senderFrame: page }, win, new Map([[1, win]]), PORT),
    win,
  );
});

void test("any other sender is refused", () => {
  const win = windowShowing(page);
  const known = new Map([[1, win]]);
  const sender = win.webContents;
  const elsewhere = { ...page, url: "http://127.0.0.1:9/" };
  const moved = windowShowing(elsewhere);
  const cases: [string, unknown, unknown, Map<number, unknown>, number | null][] = [
    ["sub-frame", { sender, senderFrame: { ...page, routingId: 2 } }, win, known, PORT],
    ["gone frame", { sender, senderFrame: null }, win, known, PORT],
    ["no window", { sender, senderFrame: page }, null, known, PORT],
    ["foreign window", { sender, senderFrame: page }, win, new Map(), PORT],
    [
      "destroyed window",
      { sender, senderFrame: page },
      { ...win, isDestroyed: () => true },
      known,
      PORT,
    ],
    [
      "another origin",
      { sender: moved.webContents, senderFrame: elsewhere },
      moved,
      new Map([[1, moved]]),
      PORT,
    ],
    ["no backend", { sender, senderFrame: page }, win, known, null],
  ];
  for (const [label, event, sentBy, windows, port] of cases) {
    assert.strictEqual(trustedSender(event, sentBy, windows, port), null, label);
  }
});

void test("only a window's record that a rule counts against the server's waits for them", () => {
  for (const name of ["SESSION_OPEN_ACKED", "TURN_ACK", "SESSION_OPEN_REFUSED", "TURN_REFUSED"]) {
    assert.ok(pairedWithServer({ process: "window", name }), name);
  }
  assert.ok(!pairedWithServer({ process: "window", name: "STREAM_BATCH_FOLDED" }));
  assert.ok(!pairedWithServer({ process: "main", name: "TURN_ACK" }));
});
