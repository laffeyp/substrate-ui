// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// What a pane does when it moves from one session to another, when the move is refused, and when
// it is dropped.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { PaneRegistry } from "../binding/pane_registry";
import { RunController } from "../run_controller";
import type { FetchOpts, FetchResult, SubstrateClient } from "../../transport/substrate_client";
import type { PaneView } from "../pane_view";
import type { RecordView } from "../record_view/record_view";
import type { Input } from "../input/input";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import { TaskStatus } from "../../vocabulary/statuses.gen";

interface Call {
  path: string;
  opts?: FetchOpts;
}
type Reply = FetchResult<unknown> | Promise<FetchResult<unknown>>;
interface Inside {
  patch(delta: Partial<PaneView>): void;
  recordView: RecordView;
  input: Input;
}

const found = (data: unknown): FetchResult<unknown> => ({ ok: true, data });
const refused = {
  ok: false,
  detail: "no such session",
  failureClass: "not_found",
} as unknown as FetchResult<unknown>;
const pause = (ms: number): Promise<void> =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

function fake(reply: (path: string, opts?: FetchOpts) => Reply) {
  const calls: Call[] = [];
  const streams: { sessionId: string; since: number }[] = [];
  const client = {
    fetchJson: async (path: string, opts?: FetchOpts): Promise<FetchResult<unknown>> => {
      calls.push({ path, opts });
      return reply(path, opts);
    },
    streamRecord: (sessionId: string, since: number) => {
      streams.push({ sessionId, since });
      return () => undefined;
    },
    streamRecordByPath: () => () => undefined,
  } as unknown as SubstrateClient;
  return { client, calls, streams };
}

const inside = (controller: RunController): Inside => controller as unknown as Inside;
const manifest = (path: string): FetchResult<unknown> => {
  const match = /^\/api\/session\/([^/]+)$/.exec(path);
  return found(match ? { session_id: match[1], status: "parked" } : {});
};

void test("a delegate call open in the session before asks nothing of the next one", async () => {
  const { client, calls } = fake(manifest);
  const controller = new RunController(client);
  inside(controller).patch({ sessionId: "s_first" });
  inside(controller).recordView.delegateCalls.set("c1", 1);
  await controller.listing.refreshChildren();
  await controller.attach.openRecord("s_second");
  calls.length = 0;
  await pause(650);
  assert.deepStrictEqual(
    calls.filter((call) => call.path.endsWith("/children")),
    [],
  );
});

void test("a new session or record forgets the old one's waiting work", async () => {
  for (const move of [
    (controller: RunController) => controller.attach.openSession({ driver: "d" }),
    (controller: RunController) => controller.attach.attachRecordRoot("/r", "run" as never),
  ]) {
    const { client } = fake(() => found({ session_id: "s_new" }));
    const controller = new RunController(client);
    inside(controller).recordView.delegateCalls.set("c1", 1);
    inside(controller).input.saveWarnings.set(-1, -3);
    inside(controller).input.ackPending = { sessionId: "s_old", turnIndex: 0 };
    await move(controller);
    assert.strictEqual(inside(controller).recordView.delegateCalls.size, 0);
    assert.strictEqual(inside(controller).input.saveWarnings.size, 0);
    assert.strictEqual(inside(controller).input.ackPending, null);
    controller.disconnect();
  }
});

void test("attaching the same session again keeps the turn that awaits its ack", async () => {
  const { client } = fake(manifest);
  const controller = new RunController(client);
  inside(controller).patch({ sessionId: "s_first" });
  const pending = { sessionId: "s_first", turnIndex: 2 };
  inside(controller).input.ackPending = pending;
  await controller.attach.attachExisting("s_first");
  assert.deepStrictEqual(inside(controller).input.ackPending, pending);
  controller.disconnect();
});

void test("a refused attach draws and follows the session the pane held", async () => {
  const { client, streams } = fake((path) =>
    path === "/api/session/s_gone" ? refused : manifest(path),
  );
  const controller = new RunController(client);
  await controller.attach.attachExisting("s_first");
  streams.length = 0;
  await controller.attach.attachExisting("s_gone");
  assert.strictEqual(controller.snapshot().sessionId, "s_first");
  assert.match(controller.snapshot().lastError ?? "", /no such session/);
  assert.deepStrictEqual(streams, [{ sessionId: "s_first", since: -1 }]);
  controller.disconnect();
});

void test("no old row is drawn while the next attach is in flight", async () => {
  let answer: (result: FetchResult<unknown>) => void = () => undefined;
  const slow = new Promise<FetchResult<unknown>>((done) => {
    answer = done;
  });
  const { client } = fake((path) => (path === "/api/session/s_second" ? slow : manifest(path)));
  const controller = new RunController(client);
  inside(controller).patch({
    sessionId: "s_first",
    transcript: [{ seq: 1, kind: EnvelopeKind.UserMessage, role: "user", text: "old" }],
  });
  const attached = controller.attach.attachExisting("s_second");
  assert.deepStrictEqual(controller.snapshot().transcript, []);
  answer(manifest("/api/session/s_second"));
  await attached;
  assert.strictEqual(controller.snapshot().sessionId, "s_second");
  controller.disconnect();
});

void test("the attach asked for last wins when an earlier one answers after it", async () => {
  let answer: (result: FetchResult<unknown>) => void = () => undefined;
  const slow = new Promise<FetchResult<unknown>>((done) => {
    answer = done;
  });
  const { client } = fake((path) => (path === "/api/session/s_slow" ? slow : manifest(path)));
  const controller = new RunController(client);
  const first = controller.attach.attachExisting("s_slow");
  await controller.attach.attachExisting("s_last");
  answer(manifest("/api/session/s_slow"));
  await first;
  assert.strictEqual(controller.snapshot().sessionId, "s_last");
  controller.disconnect();
});

void test("a dropped pane asks nothing more", async () => {
  const { client, calls } = fake((path) =>
    path.endsWith("/children")
      ? found({ children: [] })
      : found({ tasks: [{ task_id: "t", status: TaskStatus.RUNNING }] }),
  );
  const registry = new PaneRegistry({ makeClient: () => client });
  const controller = registry.spawn(1);
  inside(controller).patch({ sessionId: "s_first" });
  inside(controller).recordView.delegateCalls.set("c1", 1);
  await controller.listing.refreshChildren();
  controller.projections.refreshLanguage();
  const inFlight = controller.listing.refreshChildren();
  registry.drop(1);
  await inFlight;
  calls.length = 0;
  await pause(650);
  assert.deepStrictEqual(calls, []);
});

void test("/model on an open session changes the session's model", async () => {
  const { client, calls } = fake((path, opts) =>
    opts?.method === "PATCH"
      ? found({ session_id: "s_first", driver: (opts.body as { driver: string }).driver })
      : manifest(path),
  );
  const controller = new RunController(client);
  inside(controller).patch({ sessionId: "s_first", driver: "old", driverRoster: ["new"] });
  await controller.commands.submitLine("/model new");
  await pause(0);
  const sent = calls.filter((call) => call.opts?.method === "PATCH");
  assert.deepStrictEqual(
    sent.map((call) => [call.path, call.opts?.body]),
    [["/api/session/s_first", { driver: "new", driver_params: null }]],
  );
  assert.strictEqual(controller.snapshot().driver, "new");
  assert.match(controller.snapshot().transcript.at(-1)?.text ?? "", /model set to new/);
});

void test("a refused /model leaves the pane naming the model the session runs", async () => {
  const { client } = fake((path, opts) => (opts?.method === "PATCH" ? refused : manifest(path)));
  const controller = new RunController(client);
  inside(controller).patch({ sessionId: "s_first", driver: "old", driverRoster: ["new"] });
  await controller.commands.submitLine("/model new");
  await pause(0);
  assert.strictEqual(controller.snapshot().driver, "old");
  assert.match(controller.snapshot().transcript.at(-1)?.text ?? "", /model not changed/);
});
