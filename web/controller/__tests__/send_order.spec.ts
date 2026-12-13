// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The POSTs of one Input go out in the order sendTurn was called, whatever each send waits for
// first; a send waits for the one before it to issue its POST or give up, never for its answer, and
// its TURN_SUBMITTED, which starts the 10 s the turn has to be acknowledged (rule T6), is written
// once its own turn to go out has come.

import { test } from "node:test";
import assert from "node:assert";
import { RunController } from "../run_controller";
import { setBeforeTurn } from "../input/input";
import type { FetchOpts, FetchResult, SubstrateClient } from "../../transport/substrate_client";
import { bufferedSignals, clearBuffer } from "../../instrumentation/signal_emitter";
import { Signal } from "../../vocabulary/signals.gen";

interface Deferred<T> {
  promise: Promise<T>;
  settle: (value: T) => void;
}

interface Posted {
  url: string;
  text: string;
}

type Answer = Promise<FetchResult<unknown>>;

const GOOD: FetchResult<unknown> = { ok: true, data: {} };
const REFUSED: FetchResult<unknown> = {
  ok: false,
  status: 400,
  failureClass: "http_error",
  detail: "no",
};
const FOLDER = { kind: "folder", label: "lib/", ref: "lib" };

function deferred<T>(): Deferred<T> {
  let settle: (value: T) => void = () => undefined;
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return { promise, settle };
}

const flush = (): Promise<void> => new Promise((resolve) => setImmediate(resolve));
const texts = (posted: Posted[]): string[] => posted.map((turn) => turn.text);

function paneOn(
  posted: Posted[],
  listing: (url: string) => Answer,
  post: (text: string) => Answer = () => Promise.resolve(GOOD),
): RunController {
  const client = {
    fetchJson: (url: string, opts?: FetchOpts): Answer => {
      if (url.includes("/files/list")) return listing(url);
      const text = (opts?.body as { text: string }).text;
      posted.push({ url, text });
      return post(text);
    },
    streamRecord: () => () => undefined,
    streamRecordByPath: () => () => undefined,
  } as unknown as SubstrateClient;
  const pane = new RunController(client);
  pane.paneId = 1;
  (pane as unknown as { patch(d: { sessionId: string }): void }).patch({ sessionId: "s_one" });
  return pane;
}

const listed = (): Answer => Promise.resolve({ ok: true, data: { files: ["lib/a.ts"] } });

void test("a plain message sent while a listing is slow posts after the message that waits for it", async () => {
  const posted: Posted[] = [];
  const slow = deferred<FetchResult<unknown>>();
  const pane = paneOn(posted, () => slow.promise);
  const first = pane.input.sendTurn("one", { attachments: [FOLDER] });
  const second = pane.input.sendTurn("two");
  await flush();
  assert.deepStrictEqual(texts(posted), []);
  slow.settle({ ok: true, data: { files: ["lib/a.ts"] } });
  await Promise.all([first, second]);
  assert.deepStrictEqual(texts(posted), ["one", "two"]);
});

void test("a plain message sent while the save before sending is slow posts after the one that waits for it", async () => {
  const posted: Posted[] = [];
  const slow = deferred<{ saved: number; refused: { path: string; why: string }[] }>();
  let calls = 0;
  setBeforeTurn(() => {
    calls += 1;
    return calls === 1 ? slow.promise : Promise.resolve({ saved: 0, refused: [] });
  });
  const pane = paneOn(posted, listed);
  const first = pane.input.sendTurn("one");
  const second = pane.input.sendTurn("two");
  await flush();
  assert.deepStrictEqual(texts(posted), []);
  slow.settle({ saved: 1, refused: [] });
  await Promise.all([first, second]);
  setBeforeTurn(null);
  assert.deepStrictEqual(texts(posted), ["one", "two"]);
});

void test("a listing that fails delays the next message and does not stop it", async () => {
  const posted: Posted[] = [];
  const slow = deferred<FetchResult<unknown>>();
  const pane = paneOn(posted, () => slow.promise);
  const first = pane.input.sendTurn("one", { attachments: [FOLDER] });
  const second = pane.input.sendTurn("two");
  await flush();
  assert.deepStrictEqual(texts(posted), []);
  slow.settle(REFUSED);
  await Promise.all([first, second]);
  assert.deepStrictEqual(texts(posted), ["one", "two"]);
});

void test("a message waits for the POST before it to be issued, not answered", async () => {
  const posted: Posted[] = [];
  const unanswered = deferred<FetchResult<unknown>>();
  const pane = paneOn(posted, listed, (text) =>
    text === "one" ? unanswered.promise : Promise.resolve(GOOD),
  );
  const first = pane.input.sendTurn("one");
  const second = pane.input.sendTurn("two");
  await second;
  assert.deepStrictEqual(texts(posted), ["one", "two"]);
  unanswered.settle(GOOD);
  await first;
});

void test("a refused message does not block the one after it", async () => {
  const posted: Posted[] = [];
  const pane = paneOn(posted, listed, (text) => Promise.resolve(text === "one" ? REFUSED : GOOD));
  await pane.input.sendTurn("one");
  await pane.input.sendTurn("two");
  assert.deepStrictEqual(texts(posted), ["one", "two"]);
});

void test("a message in another session does not wait for one still listing in the first", async () => {
  const posted: Posted[] = [];
  const slow = deferred<FetchResult<unknown>>();
  const pane = paneOn(posted, () => slow.promise);
  const first = pane.input.sendTurn("one", { attachments: [FOLDER] });
  await flush();
  (pane as unknown as { patch(d: { sessionId: string }): void }).patch({ sessionId: "s_two" });
  pane.input.reset("s_two");
  await pane.input.sendTurn("two");
  assert.deepStrictEqual(
    posted.map((turn) => turn.url),
    ["/api/session/s_two/turn"],
  );
  slow.settle({ ok: true, data: { files: [] } });
  await first;
  assert.deepStrictEqual(texts(posted), ["two", "one"]);
});

void test("a message queued behind a slow listing writes TURN_SUBMITTED when its own turn to go out has come", async () => {
  const posted: Posted[] = [];
  const submitted = (): number =>
    bufferedSignals().filter((record) => String(record.name) === String(Signal.TURN_SUBMITTED))
      .length;
  const lists = new Map([
    ["lib", deferred<FetchResult<unknown>>()],
    ["src", deferred<FetchResult<unknown>>()],
  ]);
  const pane = paneOn(posted, (url) => {
    const folder = decodeURIComponent(url.split("dir=")[1]);
    return lists.get(folder)!.promise;
  });
  clearBuffer();
  const first = pane.input.sendTurn("one", { attachments: [FOLDER] });
  const second = pane.input.sendTurn("two", {
    attachments: [{ kind: "folder", label: "src/", ref: "src" }],
  });
  await flush();
  assert.strictEqual(submitted(), 1);
  lists.get("lib")!.settle({ ok: true, data: { files: ["lib/a.ts"] } });
  await first;
  await flush();
  assert.deepStrictEqual(texts(posted), ["one"]);
  assert.strictEqual(submitted(), 2);
  lists.get("src")!.settle({ ok: true, data: { files: ["src/b.ts"] } });
  await second;
  assert.deepStrictEqual(texts(posted), ["one", "two"]);
});
