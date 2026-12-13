// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Each of the three polls (tasks, runs, delegate children) has at most one read in flight: a call
// that arrives while a read is unanswered sends nothing, and one more read runs when that read
// ends.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { RunListing } from "../run_record/run_listing";
import type { PaneView, ViewStore } from "../pane_view";
import type { TranscriptPort } from "../record_view/record_types";
import type { FetchOpts, FetchResult, SubstrateClient } from "../../transport/substrate_client";
import { Signal } from "../../vocabulary/signals.gen";

interface Request {
  path: string;
  method: string | undefined;
  answer(data: unknown): void;
}

const settle = (): Promise<void> =>
  new Promise((done) => {
    setImmediate(done);
  });

function listing() {
  const requests: Request[] = [];
  const emitted: unknown[] = [];
  const paneView = { sessionId: "s_a", backgroundTasks: [], runs: [] } as unknown as PaneView;
  const client = {
    fetchJson: (path: string, opts?: FetchOpts): Promise<FetchResult<unknown>> =>
      new Promise((done) => {
        requests.push({
          path,
          method: opts?.method,
          answer: (data) => {
            done({ ok: true, data });
          },
        });
      }),
  } as unknown as SubstrateClient;
  const store = {
    snapshot: () => paneView,
    patch: (delta: Partial<PaneView>) => Object.assign(paneView, delta),
    emit: (tag: unknown, payload: unknown) => emitted.push([tag, payload]),
    paneId: 1,
  } as unknown as ViewStore;
  const port = { appendNote: () => undefined } as unknown as TranscriptPort;
  const work = new RunListing(store, client, port, new Map<string, number>());
  const paths = () => requests.map((request) => request.path);
  return { work, requests, emitted, paneView, paths };
}

const polls = [
  { name: "refreshTasks", route: "/api/session/s_a/tasks", reply: { tasks: [] } },
  { name: "refreshRuns", route: "/api/session/s_a/runs", reply: { runs: [] } },
  { name: "refreshChildren", route: "/api/session/s_a/children", reply: { children: [] } },
] as const;

for (const poll of polls) {
  void test(
    `${poll.name}: two calls while the first read is unanswered send one request`,
    { timeout: 3000 },
    async () => {
      const { work, requests, paths } = listing();
      const first = work[poll.name]();
      const second = work[poll.name]();
      await settle();
      assert.deepStrictEqual(paths(), [poll.route]);
      requests[0]?.answer(poll.reply);
      await settle();
      requests[1]?.answer(poll.reply);
      await Promise.all([first, second]);
      work.dispose();
    },
  );

  void test(
    `${poll.name}: calls that arrive during a read cost one more read when it ends`,
    { timeout: 3000 },
    async () => {
      const { work, requests, paths } = listing();
      const calls = [work[poll.name](), work[poll.name](), work[poll.name]()];
      await settle();
      requests[0]?.answer(poll.reply);
      await settle();
      assert.deepStrictEqual(paths(), [poll.route, poll.route]);
      requests[1]?.answer(poll.reply);
      await Promise.all(calls);
      await settle();
      assert.deepStrictEqual(paths(), [poll.route, poll.route]);
      work.dispose();
    },
  );

  void test(
    `${poll.name}: a call with no read in flight sends at once`,
    { timeout: 3000 },
    async () => {
      const { work, requests, paths } = listing();
      const first = work[poll.name]();
      await settle();
      requests[0]?.answer(poll.reply);
      await first;
      const second = work[poll.name]();
      await settle();
      assert.deepStrictEqual(paths(), [poll.route, poll.route]);
      requests[1]?.answer(poll.reply);
      await second;
      work.dispose();
    },
  );

  void test(
    `${poll.name}: a new session reads the new session at once and drops the old answer`,
    { timeout: 3000 },
    async () => {
      const { work, requests, paneView, paths } = listing();
      const old = work[poll.name]();
      await settle();
      (paneView as { sessionId: string }).sessionId = "s_b";
      const fresh = work[poll.name]();
      await settle();
      assert.deepStrictEqual(paths(), [poll.route, poll.route.replace("s_a", "s_b")]);
      const rows = {
        refreshTasks: { tasks: [{ task_id: "from_a", status: "done" }] },
        refreshRuns: { runs: [{ run_id: "from_a", running: false }] },
        refreshChildren: { children: [] },
      }[poll.name];
      requests[0]?.answer(rows);
      await old;
      assert.deepStrictEqual(paneView.backgroundTasks, []);
      assert.deepStrictEqual(paneView.runs, []);
      requests[1]?.answer(poll.reply);
      await fresh;
      await settle();
      assert.strictEqual(requests.length, 2);
      work.dispose();
    },
  );

  void test(`${poll.name}: a dropped pane sends no queued read`, { timeout: 3000 }, async () => {
    const { work, requests } = listing();
    const calls = [work[poll.name](), work[poll.name]()];
    await settle();
    work.dispose();
    requests[0]?.answer(poll.reply);
    await Promise.all(calls);
    await settle();
    assert.strictEqual(requests.length, 1);
  });
}

void test(
  "refreshChildren keeps the earliest since asked for while a read is in flight",
  { timeout: 3000 },
  async () => {
    const { work, requests, emitted } = listing();
    const child = { session_id: "c_1", driver: "d", created_at: 12 };
    const calls = [work.refreshChildren(20), work.refreshChildren(15), work.refreshChildren(10)];
    await settle();
    requests[0]?.answer({ children: [child] });
    await settle();
    assert.deepStrictEqual(emitted, []);
    requests[1]?.answer({ children: [child] });
    await Promise.all(calls);
    assert.deepStrictEqual(emitted, [
      [Signal.DELEGATE_CHILD_STARTED, { session_id: "c_1", driver: "d" }],
    ]);
    work.dispose();
  },
);

void test(
  "refreshChildren asks for the earliest since, not the last one asked",
  { timeout: 3000 },
  async () => {
    const { work, requests, emitted } = listing();
    const child = { session_id: "c_1", driver: "d", created_at: 12 };
    const calls = [work.refreshChildren(20), work.refreshChildren(10), work.refreshChildren(30)];
    await settle();
    requests[0]?.answer({ children: [child] });
    await settle();
    requests[1]?.answer({ children: [child] });
    await Promise.all(calls);
    assert.deepStrictEqual(emitted, [
      [Signal.DELEGATE_CHILD_STARTED, { session_id: "c_1", driver: "d" }],
    ]);
    work.dispose();
  },
);

void test(
  "stopTask resolves after a read that began after the stop",
  { timeout: 3000 },
  async () => {
    const { work, requests, paths } = listing();
    const reading = work.refreshTasks();
    await settle();
    let stopped = false;
    const stopping = work.stopTask("t_1").then(() => {
      stopped = true;
    });
    await settle();
    requests[1]?.answer({});
    await settle();
    requests[0]?.answer({ tasks: [] });
    await settle();
    assert.strictEqual(stopped, false);
    assert.deepStrictEqual(paths(), [
      "/api/session/s_a/tasks",
      "/api/session/s_a/tasks/t_1/stop",
      "/api/session/s_a/tasks",
    ]);
    requests[2]?.answer({ tasks: [] });
    await stopping;
    await reading;
    assert.strictEqual(stopped, true);
    work.dispose();
  },
);
