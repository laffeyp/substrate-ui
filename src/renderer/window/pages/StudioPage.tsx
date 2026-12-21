// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Studio, the page a topology is to be authored on: its header, the form or the canvas, and the run
// bar under them. The page is inert: everything under the header is dimmed and takes no pointer.
// Its state and actions are src/renderer/window/pages/studio_page.ts.

import * as React from "react";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { StudioCanvas } from "./StudioCanvas";
import { StudioForm } from "./StudioForm";
import { StudioInput } from "./StudioInput";
import { doBuild, doValidate, dragCard, studio, type StudioState } from "./studio_page";
import { emit as emitSignal } from "../../instrumentation/signal_emitter";
import { PageDrawnPage, Signal } from "../../vocabulary/signals.gen";

const set = (patch: Partial<StudioState>) => studio.set(patch);

export function StudioPage(): React.ReactElement {
  const st = useSyncExternalStore(studio.subscribe, studio.getSnapshot);
  const rows = st.prods.length + st.sviews.length + st.trigs.length + st.sroutes.length;
  useEffect(() => {
    emitSignal(Signal.PAGE_DRAWN, { page: PageDrawnPage.STUDIO, rows, inert: true });
  }, [rows]);
  const drag = useRef<string | null>(null);
  useEffect(() => {
    const move = (ev: MouseEvent) => {
      if (drag.current) dragCard(drag.current, ev.movementX, ev.movementY);
    };
    const up = () => {
      drag.current = null;
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
    return () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
  }, []);
  const tab = (on: boolean): React.CSSProperties => ({
    cursor: "pointer",
    padding: "2px 10px",
    whiteSpace: "nowrap",
    color: on ? "#d7dade" : "#62676f",
    background: on ? "#2e3138" : "transparent",
  });
  const resp = (on: boolean): React.CSSProperties => ({
    cursor: "pointer",
    padding: "3px 10px",
    color: on ? "#d7dade" : "#62676f",
    background: on ? "#2e3138" : "transparent",
  });
  return (
    <div
      style={{
        flex: 1,
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        background: "#212327",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 14,
          padding: "12px 40px 0",
          fontSize: 11.5,
          flex: "none",
        }}
      >
        <span style={{ color: "#62676f" }}>studio · author a topology</span>
        <span
          style={{
            flex: "none",
            display: "flex",
            border: "1px solid rgba(255,255,255,.09)",
            borderRadius: 4,
            overflow: "hidden",
          }}
        >
          <span onClick={() => set({ studioView: "form" })} style={tab(st.studioView === "form")}>
            form
          </span>
          <span
            onClick={() => set({ studioView: "canvas" })}
            style={tab(st.studioView === "canvas")}
          >
            canvas
          </span>
        </span>
        <span style={{ marginLeft: "auto", color: "#62676f" }}>coming soon…</span>
      </div>
      <div
        style={{
          opacity: 0.4,
          pointerEvents: "none",
          flex: 1,
          display: "flex",
          flexDirection: "column",
          minHeight: 0,
        }}
      >
        {st.studioView === "form" && <StudioForm state={st} />}
        {st.studioView === "canvas" && (
          <StudioCanvas
            state={st}
            onGrab={(name) => {
              drag.current = name;
            }}
          />
        )}
        <div
          style={{
            flex: "none",
            display: "flex",
            gap: 10,
            alignItems: "center",
            padding: "10px 40px 16px",
            flexWrap: "wrap",
            fontSize: 12,
          }}
        >
          <span style={{ color: "#62676f", fontSize: 11 }}>responder</span>
          <span
            style={{
              flex: "none",
              display: "flex",
              border: "1px solid rgba(255,255,255,.09)",
              borderRadius: 4,
              overflow: "hidden",
              fontSize: 11.5,
            }}
          >
            <span
              onClick={() => set({ responder: "deterministic" })}
              style={resp(st.responder === "deterministic")}
            >
              deterministic
            </span>
            <span
              onClick={() => set({ responder: "ollama" })}
              style={resp(st.responder === "ollama")}
            >
              ollama
            </span>
          </span>
          <span style={{ color: "#62676f", fontSize: 11 }}>seed</span>
          <StudioInput value={st.seed} onChange={(seed) => set({ seed })} style={{ width: 44 }} />
          <span style={{ color: "#62676f", fontSize: 11 }}>model</span>
          <StudioInput
            value={st.model}
            onChange={(model) => set({ model })}
            style={{ width: 100 }}
          />
          <span
            onClick={() => {
              void doValidate();
            }}
            style={{
              padding: "6px 16px",
              background: "#2e3138",
              borderRadius: 5,
              color: "#d7dade",
              cursor: "pointer",
            }}
          >
            validate
          </span>
          <span
            onClick={() => {
              void doBuild();
            }}
            style={{
              padding: "6px 16px",
              background: "#1a1c20",
              border: "1px solid #82a5c8",
              borderRadius: 5,
              color: "#82a5c8",
              cursor: "pointer",
              fontWeight: 600,
            }}
          >
            build &amp; launch ▸
          </span>
          <span style={{ color: "#62676f", fontSize: 11 }}>
            deterministic = pure + seeded (replay-stable) · ollama = a real local LLM, fails loudly
            if not running
          </span>
          <div
            style={{
              flexBasis: "100%",
              padding: "10px 13px",
              background: "#1a1c20",
              borderRadius: 6,
              color: st.studioOutColor,
              fontSize: 12,
            }}
          >
            <span style={{ color: "#62676f", marginRight: 8 }}>output</span>
            {st.studioOut}
          </div>
        </div>
      </div>
    </div>
  );
}
