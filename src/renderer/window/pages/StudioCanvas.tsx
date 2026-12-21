// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Studio's node graph: a card for each Producer, the edges and labels of the Triggers and Routes
// that join them, and the slots the Routes fill. Where each stands is
// src/renderer/window/pages/studio_canvas.ts.

import * as React from "react";
import {
  canvasGeometry,
  cardPlace,
  type CanvasEdge,
  type CanvasLabel,
  type CanvasSlot,
  type Point,
} from "./studio_canvas";
import type { StudioProducer, StudioState } from "./studio_page";

function Edges({ edges }: { edges: CanvasEdge[] }): React.ReactElement {
  return (
    <svg
      viewBox="0 0 960 420"
      preserveAspectRatio="none"
      style={{
        position: "absolute",
        inset: 0,
        width: 960,
        height: 420,
        pointerEvents: "none",
      }}
    >
      {edges.map((edge, index) => (
        <path
          key={index}
          d={edge.path}
          stroke={edge.stroke}
          strokeWidth="1.5"
          fill="none"
          strokeDasharray={edge.dash}
        />
      ))}
    </svg>
  );
}

function EdgeLabel({ label }: { label: CanvasLabel }): React.ReactElement {
  return (
    <div
      style={{
        position: "absolute",
        left: label.x,
        top: label.y,
        color: label.fill,
        fontSize: 10,
        background: "rgba(26,28,32,.88)",
        borderRadius: 4,
        padding: "1px 6px",
        pointerEvents: "none",
        whiteSpace: "nowrap",
      }}
    >
      {label.text}
    </div>
  );
}

function ProducerCard({
  producer,
  place,
  onGrab,
}: {
  producer: StudioProducer;
  place: Point;
  onGrab: (name: string) => void;
}): React.ReactElement {
  return (
    <div
      onMouseDown={(event) => {
        event.preventDefault();
        onGrab(producer.name);
      }}
      style={{
        position: "absolute",
        left: place.x,
        top: place.y,
        background: "#26292e",
        border: `1px solid ${producer.initial ? "#82a5c8" : "rgba(255,255,255,.12)"}`,
        borderRadius: 8,
        padding: "8px 12px",
        cursor: "grab",
        userSelect: "none",
        minWidth: 110,
        pointerEvents: "auto",
      }}
    >
      <div style={{ color: "#e2e5e9", fontWeight: 600 }}>{producer.name}</div>
      <div style={{ color: "#82a5c8", fontSize: 11 }}>emits {producer.emits || "—"}</div>
      {producer.initial && <div style={{ color: "#62676f", fontSize: 10 }}>▸ initial</div>}
    </div>
  );
}

function RouteSlot({ slot }: { slot: CanvasSlot }): React.ReactElement {
  return (
    <div
      style={{
        position: "absolute",
        left: slot.x,
        top: slot.y,
        background: "rgba(160,143,201,.12)",
        border: "1px dashed #a08fc9",
        borderRadius: 6,
        padding: "5px 9px",
        color: "#a08fc9",
        fontSize: 11,
      }}
    >
      slot: {slot.slot}
    </div>
  );
}

export function StudioCanvas({
  state,
  onGrab,
}: {
  state: StudioState;
  onGrab: (name: string) => void;
}): React.ReactElement {
  const { edges, labels, slots } = canvasGeometry(state);
  return (
    <div style={{ flex: 1, overflow: "auto", padding: "14px 40px 8px" }}>
      <div style={{ fontSize: 11, color: "#62676f", marginBottom: 8 }}>
        node-graph — drag the Producer cards; solid edges are Triggers; dashed edges feed a Route's
        named slot
      </div>
      <div
        style={{
          position: "relative",
          height: 420,
          border: "1px solid rgba(255,255,255,.07)",
          borderRadius: 8,
          background: "#1a1c20",
          overflow: "hidden",
          width: 960,
        }}
      >
        <Edges edges={edges} />
        {labels.map((label, index) => (
          <EdgeLabel key={index} label={label} />
        ))}
        {state.prods.map((producer, index) => (
          <ProducerCard
            key={index}
            producer={producer}
            place={cardPlace(state, producer.name, index)}
            onGrab={onGrab}
          />
        ))}
        {slots.map((slot, index) => (
          <RouteSlot key={index} slot={slot} />
        ))}
      </div>
    </div>
  );
}
