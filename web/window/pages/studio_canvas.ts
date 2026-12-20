// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Where Studio's canvas puts its drawings, worked out from the topology being authored: an edge and
// a label for each Trigger and each Route that joins two Producers, and the slot each Route fills.

import type { StudioRoute, StudioState, StudioTrigger } from "./studio_page";

export interface Point {
  x: number;
  y: number;
}
export interface CanvasEdge {
  path: string;
  stroke: string;
  dash: string;
}
export interface CanvasLabel extends Point {
  fill: string;
  text: string;
}
export interface CanvasSlot extends Point {
  slot: string;
}
interface Link {
  edge: CanvasEdge;
  label: CanvasLabel;
}

const TRIGGER_STROKE = "#62676f";
const ROUTE_STROKE = "#a08fc9";

export function cardPlace(state: StudioState, name: string, index: number): Point {
  return state.cardPos[name] || { x: 120 + (index % 3) * 260, y: 300 };
}

function producerPlace(state: StudioState, name: string): Point {
  const index = state.prods.findIndex((producer) => producer.name === name);
  return cardPlace(state, name, Math.max(index, 0));
}

function producerOf(state: StudioState, kind: string): string | null {
  const producer = state.prods.find((candidate) =>
    candidate.emits
      .split(",")
      .map((emitted) => emitted.trim())
      .includes(kind),
  );
  return producer ? producer.name : null;
}

const hasProducer = (state: StudioState, name: string): boolean =>
  state.prods.some((producer) => producer.name === name);

const targetOf = (route: StudioRoute): string => route.slot.split(".")[0];

function triggerLink(state: StudioState, trigger: StudioTrigger): Link | null {
  const view = state.sviews.find((candidate) => candidate.name === trigger.view);
  const counted = view ? /of\s+(\w+)/.exec(view.def) : null;
  const source = counted ? producerOf(state, counted[1]) : null;
  if (!source || !hasProducer(state, trigger.starts)) return null;
  const from = producerPlace(state, source);
  const to = producerPlace(state, trigger.starts);
  const fromY = from.y + 26;
  const toY = to.y + 26;
  return {
    edge: {
      path: `M ${from.x + 140} ${fromY} C ${from.x + 210} ${fromY} ${to.x - 70} ${toY} ${to.x} ${toY}`,
      stroke: TRIGGER_STROKE,
      dash: "",
    },
    label: {
      x: (from.x + to.x) / 2 - 55,
      y: (from.y + to.y) / 2 + 16,
      fill: "#c9a0b8",
      text: `${trigger.id} · ${trigger.view} ≥ ${trigger.n}`,
    },
  };
}

function routeLink(state: StudioState, route: StudioRoute): Link | null {
  const source = producerOf(state, route.kind);
  const target = targetOf(route);
  if (!source || !hasProducer(state, target)) return null;
  const from = producerPlace(state, source);
  const to = producerPlace(state, target);
  const start = `${from.x + 140} ${from.y + 10}`;
  const bends = `${from.x + 240} ${from.y - 40} ${to.x - 60} ${to.y - 30}`;
  return {
    edge: {
      path: `M ${start} C ${bends} ${to.x + 150} ${to.y + 4}`,
      stroke: ROUTE_STROKE,
      dash: "4 3",
    },
    label: {
      x: (from.x + to.x) / 2 - 55,
      y: Math.max(6, Math.min(from.y, to.y) - 42),
      fill: ROUTE_STROKE,
      text: `${route.id} · ${route.kind} → ${route.slot}`,
    },
  };
}

function routeSlot(state: StudioState, route: StudioRoute): CanvasSlot | null {
  const target = targetOf(route);
  if (!hasProducer(state, target)) return null;
  const place = producerPlace(state, target);
  return { slot: route.slot.split(".")[1] || route.slot, x: place.x + 150, y: place.y - 2 };
}

export function canvasGeometry(state: StudioState): {
  edges: CanvasEdge[];
  labels: CanvasLabel[];
  slots: CanvasSlot[];
} {
  const links = [
    ...state.trigs.map((trigger) => triggerLink(state, trigger)),
    ...state.sroutes.map((route) => routeLink(state, route)),
  ].filter((link) => link !== null);
  return {
    edges: links.map((link) => link.edge),
    labels: links.map((link) => link.label),
    slots: state.sroutes.map((route) => routeSlot(state, route)).filter((slot) => slot !== null),
  };
}
