// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 724: the folds the editor's views keep between frames answer as the whole-record functions
// they replaced did: the activity tab (`ActivityFold` and `activityFiles`), the follow effect
// (`FollowFold` and `followItems`) and the inspector (`InspectorFold`, `fileActivity` and
// `fileHistoryState`). Every case grows one envelope array in place by random batches, as the
// controller does, and after each batch compares the fold with the whole-record function run over a
// copy of the whole array. Call ids repeat (the kernel numbers them per turn), a call's result can
// come batches after it, and some calls never get one.
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import type { RecordEnvelope } from "../../controller/record_view/record_types";
import { activityFiles } from "../derive/activity_files";
import { ActivityFold } from "../derive/activity_fold";
import { followItems } from "../derive/follow";
import { FollowFold } from "../derive/follow_fold";
import { fileActivity, fileHistoryState, resultOf, turnOf } from "../derive/inspector";
import { InspectorFold } from "../derive/inspector_fold";
import { RecordIndex, idKey } from "../derive/record_index";

const WS = "/work/crumb";

function rng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

const PATHS = [
  "src/a.ts",
  "src/b.ts",
  "README.md",
  WS + "/src/a.ts",
  "./src/b.ts",
  "/etc/hosts",
  "../x",
  "src/c.ts",
];
const LINES = ["alpha", "beta", "gamma", "delta", "epsilon"];

type Pick = <T>(list: readonly T[]) => T;

/** One call's result, one of four shapes of output. */
function resultEnvelope(
  seq: number,
  id: string,
  text: string,
  rand: () => number,
  pick: Pick,
): RecordEnvelope {
  const kind = pick(["read", "grep", "write", "plain"]);
  const output =
    kind === "read"
      ? text
          .trim()
          .split("\n")
          .map((l, i) => `${i + 1}\t${l}`)
          .join("\n")
      : kind === "grep"
        ? [pick(PATHS), pick(PATHS), pick(PATHS)]
            .map((p, i) => `${p}:${i + 1}:${pick(LINES)}`)
            .join("\n")
        : kind === "write"
          ? "wrote"
          : "(file is empty)";
  return {
    seq,
    kind: EnvelopeKind.ToolResult,
    payload: { call_id: id, tool: "x", ok: rand() < 0.85, output },
  };
}

/** One harness call, of the nine tools the follow reads. */
function harnessEnvelope(
  seq: number,
  id: string,
  path: string,
  text: string,
  pick: Pick,
): RecordEnvelope {
  const tool = pick([
    "Edit",
    "Write",
    "Read",
    "Bash",
    "edit_file",
    "mcp__substrate__write_file",
    "file_change",
    "MultiEdit",
    "edit",
  ]);
  const args =
    tool === "file_change"
      ? {
          changes: [
            { kind: "update", path: pick(PATHS) },
            { kind: "update", path: pick(PATHS) },
          ],
        }
      : {
          file_path: path,
          path,
          old_string: pick(LINES),
          search: pick(LINES),
          text,
          edits: [{ old_string: pick(LINES) }],
        };
  return { seq, kind: EnvelopeKind.HarnessToolCall, payload: { call_id: id, tool, args } };
}

/** One kernel call: a read, an edit, a write, a grep, a bash or a tool the views do not read. */
function callEnvelope(
  seq: number,
  id: string,
  path: string,
  text: string,
  roll: number,
  rand: () => number,
  pick: Pick,
): RecordEnvelope {
  const call = (tool: string, args: unknown[]): RecordEnvelope => ({
    seq,
    kind: EnvelopeKind.ToolCall,
    payload: { call_id: id, tool, args },
  });
  if (roll < 0.2) return call("read_file", [path]);
  if (roll < 0.3) return call("edit_file", [path, pick(LINES), pick(LINES), rand() < 0.2]);
  if (roll < 0.36) return call("write_file", [path, text]);
  if (roll < 0.42) return call("grep", ["alpha"]);
  return roll < 0.46 ? call("bash", [`cat ${path} | head`]) : call("ls", ["."]);
}

function envelope(seq: number, rand: () => number): RecordEnvelope {
  const pick: Pick = (list) => list[Math.floor(rand() * list.length)];
  const id = pick(["c1", "c2", "c3", "c4"]);
  const path = pick(PATHS);
  const text =
    Array.from({ length: 1 + Math.floor(rand() * 4) }, () => pick(LINES)).join("\n") + "\n";
  const roll = rand();
  if (roll < 0.06)
    return {
      seq,
      kind: EnvelopeKind.UserMessage,
      payload: { turn_index: Math.floor(seq / 25), text: "hi" },
    };
  if (roll < 0.48) return callEnvelope(seq, id, path, text, roll, rand, pick);
  if (roll < 0.6) return resultEnvelope(seq, id, text, rand, pick);
  if (roll < 0.7) return harnessEnvelope(seq, id, path, text, pick);
  if (roll < 0.78)
    return {
      seq,
      kind: EnvelopeKind.HarnessToolResult,
      payload: { call_id: id, ok: rand() < 0.85, output: "done" },
    };
  if (roll < 0.9)
    return {
      seq,
      kind: EnvelopeKind.FileWritten,
      payload: {
        path,
        old_text: rand() < 0.2 ? null : text,
        new_text: pick(LINES) + "\n" + text,
        view: pick(["editor", "history", "send", "editor"]),
      },
    };
  return { seq, kind: EnvelopeKind.ToolProgress, payload: { call_id: id, chunk: "x" } };
}

function grow(envs: RecordEnvelope[], rand: () => number, seq: { n: number }): void {
  const count = 1 + Math.floor(rand() * 25);
  for (let i = 0; i < count; i++) envs.push(envelope(seq.n++, rand));
}

void test("the record index answers turnOf and resultOf", () => {
  const rand = rng(7);
  const envs: RecordEnvelope[] = [];
  const index = new RecordIndex();
  const seq = { n: 0 };
  for (let batch = 0; batch < 6; batch++) {
    grow(envs, rand, seq);
    index.sync(envs);
    const turn = turnOf(envs);
    for (const e of envs) {
      assert.deepStrictEqual(index.turnAt(e.seq), turn(e.seq), `turn at seq ${e.seq}`);
      if (e.kind === EnvelopeKind.ToolCall)
        assert.strictEqual(
          index.resultAfter(EnvelopeKind.ToolResult, e.payload.call_id, e.seq),
          resultOf(envs, e),
          `result of seq ${e.seq}`,
        );
    }
  }
  assert.strictEqual(idKey({}), null);
  assert.strictEqual(idKey(undefined), "u");
  assert.notStrictEqual(idKey("1"), idKey(1));
});

void test("the activity fold lists the files as activityFiles does, after every batch", () => {
  const seen = { files: 0, grep: 0, touched: 0 };
  for (let seed = 1; seed <= 40; seed++) {
    const rand = rng(seed);
    const envs: RecordEnvelope[] = [];
    const fold = new ActivityFold();
    const seq = { n: 0 };
    for (let batch = 0; batch < 10; batch++) {
      grow(envs, rand, seq);
      const files = fold.files(envs, WS);
      assert.deepStrictEqual(files, activityFiles([...envs], WS), `seed ${seed} batch ${batch}`);
      seen.files += files.length;
      seen.grep += files.filter((f) => f.tool === "grep").length;
      seen.touched += files.filter((f) => f.touches > 1).length;
    }
    assert.deepStrictEqual(
      fold.files(envs, null),
      activityFiles([...envs], null),
      `seed ${seed}: another workspace`,
    );
  }
  // The generator reaches the cases: files, files a grep's late result named, and files touched
  // more than once.
  assert.ok(seen.files > 500 && seen.grep > 15 && seen.touched > 200, JSON.stringify(seen));
});

void test("the follow fold holds the items followItems lists, and hands each over when it is new and when its result lands", () => {
  const seen = { items: 0, resolved: 0, open: 0, failed: 0 };
  for (let seed = 1; seed <= 40; seed++) {
    const rand = rng(seed + 500);
    const envs: RecordEnvelope[] = [];
    const seq = { n: 0 };
    grow(envs, rand, seq);
    const after = envs[envs.length - 1].seq;
    const fold = new FollowFold(WS, after);
    const delivered = new Map<number, { resultSeq: number | null; ok: boolean | null }>();
    for (let batch = 0; batch < 10; batch++) {
      grow(envs, rand, seq);
      for (const item of fold.take(envs))
        delivered.set(item.callSeq, { resultSeq: item.resultSeq, ok: item.ok });
      const expected = followItems([...envs], WS, after);
      assert.deepStrictEqual(fold.items(), expected, `seed ${seed} batch ${batch}`);
      for (const item of expected)
        assert.deepStrictEqual(
          delivered.get(item.callSeq),
          { resultSeq: item.resultSeq, ok: item.ok },
          `seed ${seed} batch ${batch}: item ${item.callSeq} was handed over as it stands`,
        );
      assert.deepStrictEqual(fold.take(envs), [], "nothing is handed over twice");
      seen.items += expected.length;
      seen.resolved += expected.filter((i) => i.resultSeq !== null).length;
      seen.open += expected.filter((i) => i.resultSeq === null).length;
      seen.failed += expected.filter((i) => i.ok === false).length;
    }
  }
  assert.ok(
    seen.items > 300 && seen.resolved > 100 && seen.open > 50 && seen.failed > 10,
    JSON.stringify(seen),
  );
});

void test("the inspector fold gives a file's activity and history as the whole-record functions do, after every batch", () => {
  const seen = { activity: 0, history: 0, hand: 0, session: 0, grep: 0 };
  for (let seed = 1; seed <= 40; seed++) {
    const rand = rng(seed + 900);
    const envs: RecordEnvelope[] = [];
    const seq = { n: 0 };
    const path = PATHS[seed % 3];
    const fold = new InspectorFold(path, WS);
    for (let batch = 0; batch < 10; batch++) {
      grow(envs, rand, seq);
      fold.sync(envs);
      assert.deepStrictEqual(
        fold.activity(),
        fileActivity([...envs], path, WS),
        `seed ${seed} batch ${batch}: activity`,
      );
      seen.activity += fold.activity().length;
      seen.grep += fold.activity().filter((r) => r.tool === "grep").length;
      seen.history += fold.history(null).rows.length;
      seen.hand += fold.history(null).rows.filter((r) => r.author === "hand").length;
      seen.session += fold.history(null).rows.filter((r) => r.author === "session").length;
      for (const current of [null, "alpha\nbeta\n", LINES.join("\n") + "\n"]) {
        assert.deepStrictEqual(
          fold.history(current),
          fileHistoryState([...envs], path, WS, current),
          `seed ${seed} batch ${batch}: history for ${JSON.stringify(current)}`,
        );
      }
      assert.strictEqual(
        fold.history(null),
        fold.history(null),
        "the same object while nothing changed",
      );
    }
  }
  assert.ok(
    seen.activity > 200 &&
      seen.grep > 10 &&
      seen.history > 100 &&
      seen.hand > 20 &&
      seen.session > 20,
    JSON.stringify(seen),
  );
});
