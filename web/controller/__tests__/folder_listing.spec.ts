// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// A folder attached to a message carries its file list as the attachment's text, read from the
// service host's files/list after the save before sending and before the POST.

import { test } from "node:test";
import assert from "node:assert";
import { RunController } from "../run_controller";
import { setBeforeTurn } from "../input/input";
import type { FetchOpts, FetchResult, SubstrateClient } from "../../transport/substrate_client";
import { clearBuffer, bufferedSignals } from "../../instrumentation/signal_emitter";
import { Signal } from "../../vocabulary/signals.gen";

interface Posted {
  text: string;
  attachments?: { kind: string; label: string; ref: string; span?: number[]; text?: string }[];
}

interface Rig {
  pane: RunController;
  order: string[];
  posted: Posted[];
  asked: string[];
}

type Listed = { files: unknown; truncated?: boolean; unreadable?: number } | "refused";

const SUBMITTED: string = Signal.TURN_SUBMITTED;

function paneOn(answer: (url: string, opts?: FetchOpts) => FetchResult<unknown>): RunController {
  const client = {
    fetchJson: (url: string, opts?: FetchOpts): Promise<FetchResult<unknown>> =>
      Promise.resolve(answer(url, opts)),
    streamRecord: () => () => undefined,
    streamRecordByPath: () => () => undefined,
  } as unknown as SubstrateClient;
  const pane = new RunController(client);
  pane.paneId = 1;
  (pane as unknown as { patch(d: { sessionId: string }): void }).patch({ sessionId: "s_test" });
  return pane;
}

function rig(listed: Listed): Rig {
  const order: string[] = [];
  const posted: Posted[] = [];
  const asked: string[] = [];
  const submitted = () => bufferedSignals().filter((record) => record.name === SUBMITTED).length;
  const pane = paneOn((url, opts) => {
    if (url.includes("/files/list")) {
      asked.push(url);
      order.push(`list submitted=${submitted()}`);
      return listed === "refused"
        ? { ok: false, status: 500, failureClass: "http_error", detail: "no" }
        : { ok: true, data: listed };
    }
    order.push("post");
    posted.push(opts?.body as Posted);
    return { ok: true, data: {} };
  });
  clearBuffer();
  return { pane, order, posted, asked };
}

const folder = (ref: string, label = `${ref.slice(ref.lastIndexOf("/") + 1)}/`) => ({
  kind: "folder",
  label,
  ref,
});
const names = (count: number, under: string) =>
  Array.from({ length: count }, (_, index) => `${under}/f${String(index).padStart(4, "0")}.ts`);

void test("a folder chip's sent attachment carries its file list, and the other chips go as they are", async () => {
  const { pane, posted } = rig({ files: ["src/lib/menu.ts"], truncated: false, unreadable: 0 });
  const file = { kind: "file", label: "cart.ts", ref: "src/cart.ts" };
  const lines = {
    kind: "lines",
    label: "cart.ts 3",
    ref: "src/cart.ts",
    span: [3, 3],
    text: "x\n",
  };
  await pane.input.sendTurn("look", { attachments: [file, folder("src/lib"), lines] });
  assert.deepStrictEqual(posted[0].attachments, [
    file,
    { kind: "folder", label: "lib/", ref: "src/lib", text: "(src/lib/, 1 file)\nsrc/lib/menu.ts" },
    lines,
  ]);
});

void test("the list is asked of files/list for that folder alone", async () => {
  const { pane, asked } = rig({ files: [] });
  await pane.input.sendTurn("look", { attachments: [folder("src/my lib")] });
  assert.deepStrictEqual(asked, ["/api/session/s_test/files/list?dir=src%2Fmy%20lib"]);
});

void test("a folder with no files reads as zero files", async () => {
  const { pane, posted } = rig({ files: [] });
  await pane.input.sendTurn("look", { attachments: [folder("empty")] });
  assert.strictEqual(posted[0].attachments?.[0].text, "(empty/, 0 files)");
});

void test("only paths under the folder are kept, whichever process answered", async () => {
  const { pane, posted } = rig({
    files: ["pkg/src/b.ts", "src/a.ts", "src/lib.ts", "src/lib/c.ts", "src/library/d.ts", "z.ts"],
  });
  await pane.input.sendTurn("look", { attachments: [folder("src/lib")] });
  assert.strictEqual(posted[0].attachments?.[0].text, "(src/lib/, 1 file)\nsrc/lib/c.ts");
});

void test("at most 200 paths are listed, then the count of the rest", async () => {
  const { pane, posted } = rig({ files: names(1234, "lib") });
  await pane.input.sendTurn("look", { attachments: [folder("lib")] });
  const rows = (posted[0].attachments?.[0].text ?? "").split("\n");
  assert.strictEqual(rows[0], "(lib/, 1,234 files)");
  assert.strictEqual(rows.length, 1 + 200 + 1);
  assert.strictEqual(rows[1], "lib/f0000.ts");
  assert.strictEqual(rows[200], "lib/f0199.ts");
  assert.strictEqual(rows[201], "(and 1,034 files more)");
});

void test("one file over the cap reads in the singular", async () => {
  const { pane, posted } = rig({ files: names(201, "lib") });
  await pane.input.sendTurn("look", { attachments: [folder("lib")] });
  const rows = (posted[0].attachments?.[0].text ?? "").split("\n");
  assert.strictEqual(rows[0], "(lib/, 201 files)");
  assert.strictEqual(rows[rows.length - 1], "(and 1 file more)");
});

void test("a walk that stopped says so in the head", async () => {
  const { pane, posted } = rig({ files: names(3, "lib"), truncated: true });
  await pane.input.sendTurn("look", { attachments: [folder("lib")] });
  assert.strictEqual(
    (posted[0].attachments?.[0].text ?? "").split("\n")[0],
    "(lib/, 3 files, the walk stopped there)",
  );
});

void test("the workspace itself is . and is listed whole", async () => {
  const { pane, posted, asked } = rig({ files: ["a.ts", "src/b.ts"] });
  await pane.input.sendTurn("look", { attachments: [folder("", "./"), folder(".")] });
  assert.deepStrictEqual(asked, [
    "/api/session/s_test/files/list",
    "/api/session/s_test/files/list",
  ]);
  for (const attachment of posted[0].attachments ?? [])
    assert.strictEqual(attachment.text, "(./, 2 files)\na.ts\nsrc/b.ts");
});

void test("a folder named with a trailing slash or a leading ./ is the same folder", async () => {
  const { pane, posted, asked } = rig({ files: ["src/a.ts"] });
  await pane.input.sendTurn("look", { attachments: [folder("./src/")] });
  assert.deepStrictEqual(asked, ["/api/session/s_test/files/list?dir=src"]);
  assert.strictEqual(posted[0].attachments?.[0].text, "(src/, 1 file)\nsrc/a.ts");
});

void test("a listing that fails leaves the folder without text and the message still goes", async () => {
  const { pane, posted } = rig("refused");
  await pane.input.sendTurn("look", { attachments: [folder("lib")] });
  assert.strictEqual(posted.length, 1);
  assert.deepStrictEqual(posted[0].attachments, [folder("lib")]);
});

void test("an answer that is not a list of paths leaves the folder without text", async () => {
  const { pane, posted } = rig({ files: "nope" });
  await pane.input.sendTurn("look", { attachments: [folder("lib")] });
  assert.deepStrictEqual(posted[0].attachments, [folder("lib")]);
});

void test("nothing is asked when the message has no folder", async () => {
  const { pane, asked, posted } = rig({ files: [] });
  await pane.input.sendTurn("look", {
    attachments: [{ kind: "file", label: "a", ref: "a.ts" }],
  });
  assert.deepStrictEqual(asked, []);
  assert.strictEqual(posted.length, 1);
});

void test("the list is read after the save and TURN_SUBMITTED, and before the POST", async () => {
  const { pane, order } = rig({ files: ["lib/a.ts"] });
  setBeforeTurn(() => {
    order.push("save");
    return Promise.resolve({ saved: 0, refused: [] });
  });
  await pane.input.sendTurn("look", { attachments: [folder("lib")] });
  setBeforeTurn(null);
  assert.deepStrictEqual(order, ["save", "list submitted=1", "post"]);
});

void test("a refused message leaves the chips as they were", async () => {
  const pane = paneOn((url) =>
    url.includes("/files/list")
      ? { ok: true, data: { files: ["lib/a.ts"] } }
      : { ok: false, status: 400, failureClass: "http_error", detail: "no" },
  );
  const chips = [folder("lib")];
  let refused = 0;
  await pane.input.sendTurn("look", { attachments: chips, onRefused: () => (refused += 1) });
  assert.strictEqual(refused, 1);
  assert.deepStrictEqual(chips, [folder("lib")]);
});
