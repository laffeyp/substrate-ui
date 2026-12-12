// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { Page } from "playwright";

export const KEY_MS = 60;
export const CHARS = "abcdefghijklmnopqrstuvwxyz0123456789";

// ── the sampler, installed in the page (plain strings: tsx's helper wrapper does not exist there)
// ──

export const FRAME_SAMPLER = `(function () {
  var df = window.__df = { frames: [], keys: [], long: [], marks: {}, folded: null, target: null, waiting: [], recording: false };
  var last = null;
  function tick(ts) {
    if (last !== null) df.frames.push(ts, ts - last);
    last = ts;
    if (df.target !== null && df.folded === null) {
      var c = window.__vm.get(2);
      if (c) { var raw = c.snapshot().rawEnvelopes; if (raw.length && raw[raw.length - 1].seq >= df.target) df.folded = performance.now(); }
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
  try { new PerformanceObserver(function (list) { list.getEntries().forEach(function (e) { df.long.push(e.startTime, e.duration); }); }).observe({ entryTypes: ["longtask"] }); } catch (e) { df.longError = String(e); }
  document.addEventListener("keydown", function (ev) {
    if (!df.recording) return;
    var entry = { key: ev.key, stamp: ev.timeStamp, handled: performance.now(), dom: null, drawn: null };
    df.keys.push(entry);
    df.waiting.push(entry);
  }, true);
  return null;
})()`;

export const WATCH_EDITOR = `(function () {
  var df = window.__df;
  var host = Array.from(document.querySelectorAll("[data-editor-code]")).filter(function (e) { return e.offsetParent !== null; })[0];
  new MutationObserver(function () {
    var batch = df.waiting;
    if (!batch.length) return;
    df.waiting = [];
    var now = performance.now();
    batch.forEach(function (e) { e.dom = now; });
    requestAnimationFrame(function () {
      var ch = new MessageChannel();
      ch.port1.onmessage = function () { var t = performance.now(); batch.forEach(function (e) { e.drawn = t; }); ch.port1.close(); };
      ch.port2.postMessage(0);
    });
  }).observe(host.shadowRoot, { childList: true, subtree: true, characterData: true });
  return null;
})()`;

/** Installed once: a keydown's stamp, the `input` event that follows it, and the draw after the
 * next frame; and a stream of frames into pane 2. */
export const VIEW_SAMPLER = `(function () {
  var vf = window.__vf = { keys: [], waiting: [], on: false, timer: null, seq: 0, n: 0 };
  document.addEventListener("keydown", function (ev) {
    if (!vf.on) return;
    var entry = { key: ev.key, stamp: ev.timeStamp, drawn: null };
    vf.keys.push(entry);
    vf.waiting.push(entry);
  }, true);
  document.addEventListener("input", function () {
    var batch = vf.waiting;
    if (!batch.length) return;
    vf.waiting = [];
    requestAnimationFrame(function () {
      var ch = new MessageChannel();
      ch.port1.onmessage = function () { var t = performance.now(); batch.forEach(function (e) { e.drawn = t; }); ch.port1.close(); };
      ch.port2.postMessage(0);
    });
  }, true);
  vf.start = function (chunks, every) {
    var c = window.__vm.get(2);
    var raw = c.snapshot().rawEnvelopes;
    vf.seq = raw[raw.length - 1].seq + 1000000;
    var sessionId = c.snapshot().sessionId;
    function push(kind, payload) { c.handleEnvelope(sessionId, { seq: vf.seq++, kind: kind, payload: payload, t: 1 }); }
    vf.timer = setInterval(function () {
      var call = "vf" + (vf.n++);
      push("ToolCall", { tool: "bash", call_id: call, args: ["echo"], step: 1 });
      for (var i = 0; i < chunks; i++) push("ToolProgress", { call_id: call, chunk: "view line " + i + "\\n" });
      push("ToolResult", { tool: "bash", call_id: call, ok: true, output: "done", step: 1 });
      push("ModelReply", { text: "reply " + vf.n });
    }, every);
  };
  vf.stop = function () { clearInterval(vf.timer); vf.timer = null; };
  return null;
})()`;

interface KeyStamp {
  key: string;
  stamp: number;
  handled: number;
  dom: number | null;
  drawn: number | null;
}
export interface SamplerReading {
  frames: number[];
  keys: KeyStamp[];
  long: number[];
  marks: Record<string, number>;
  folded: number | null;
  longError?: string;
}
export const readSampler = (win: Page) =>
  win
    .evaluate<string>(
      "JSON.stringify({ frames: window.__df.frames, keys: window.__df.keys, long: window.__df.long, marks: window.__df.marks, folded: window.__df.folded, longError: window.__df.longError })",
    )
    .then((text) => JSON.parse(text) as SamplerReading);
export const pageNow = (win: Page) => win.evaluate<number>("performance.now()");

export const between = (values: number[], from: number, to: number): number[] => {
  const out: number[] = [];
  for (let i = 0; i + 1 < values.length; i += 2)
    if (values[i] >= from && values[i] <= to) out.push(values[i + 1]);
  return out;
};
export const keyLatency = (
  keys: KeyStamp[],
  from: number,
  to: number,
): { late: number[]; undrawn: number; delay: number[] } => {
  const inPhase = keys.filter((k) => k.stamp >= from && k.stamp <= to);
  return {
    late: inPhase.filter((k) => k.drawn !== null).map((k) => (k.drawn as number) - k.stamp),
    undrawn: inPhase.filter((k) => k.drawn === null).length,
    delay: inPhase.map((k) => k.handled - k.stamp),
  };
};
export const slowest = (values: number[]) => Math.max(0, ...values);
