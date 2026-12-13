// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Meta's i/o and scene lenses (web/views/input_output_view.ts, scene_view.ts; sprints 303, 304).
//
// Run: `npm run test:unit`

import { test } from "node:test";
import assert from "node:assert";
import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import { ioDocs } from "../input_output_view";
import { DARK, LIT, SCENE_MAX_CELLS, sceneOf } from "../scene_view";

test("i/o: the input and output documents in seq order, a tool's output as text", () => {
  const docs = ioDocs([
    { seq: 1, kind: EnvelopeKind.SessionStarted, payload: {} },
    { seq: 2, kind: EnvelopeKind.UserMessage, payload: { text: "hello" } },
    {
      seq: 3,
      kind: EnvelopeKind.ToolResult,
      payload: { tool: "bash", output: { stdout: "a.txt" } },
    },
    { seq: 4, kind: EnvelopeKind.ToolResult, payload: { output: { code: 1 } } },
    { seq: 5, kind: EnvelopeKind.ModelReply, payload: { text: "hi" } },
    { seq: 6, kind: EnvelopeKind.FinalAnswer },
  ]);
  assert.deepStrictEqual(docs, [
    { seq: 2, title: "UserMessage · input", text: "hello" },
    { seq: 3, title: "ToolResult · bash", text: "a.txt" },
    { seq: 4, title: "ToolResult · tool", text: '{"code":1}' },
    { seq: 5, title: "ModelReply · output", text: "hi" },
  ]);
});

// The template: web/reveal.html at d4322e1, the dc-runtime page before the move.
test("scene: the template's search: the latest grid; an oversized or throwing one ends it with none", () => {
  const gen = (seq: number, grid: unknown) => ({ seq, kind: "Generation", payload: { grid } });
  assert.deepStrictEqual(sceneOf([]), { kind: "none" });
  assert.deepStrictEqual(
    sceneOf([
      gen(1, [
        [1, 0],
        [0, 1],
      ]),
      gen(2, [
        [0, 0],
        [1, 1],
      ]),
    ]),
    { kind: "grid", rows: 2, cols: 2, cells: [DARK, DARK, LIT, LIT] },
  );
  // Only the first row's first value is checked, and the columns are the first row's length.
  assert.deepStrictEqual(sceneOf([gen(1, [[1, 0], [0]])]), {
    kind: "grid",
    rows: 2,
    cols: 2,
    cells: [LIT, DARK, DARK],
  });
  assert.deepStrictEqual(sceneOf([gen(1, [["a"]])]), { kind: "none" });
  // Over the limit the search stops: an earlier small grid is not shown.
  const big = Array.from({ length: 21 }, () => Array.from({ length: 20 }, () => 1));
  assert.ok(21 * 20 > SCENE_MAX_CELLS);
  assert.deepStrictEqual(sceneOf([gen(1, [[1]]), gen(2, big)]), { kind: "none" });
  const throwing = {
    seq: 1,
    kind: "Generation",
    get payload(): Record<string, unknown> {
      throw new Error("proxy");
    },
  };
  assert.deepStrictEqual(sceneOf([throwing]), { kind: "none" });
});
