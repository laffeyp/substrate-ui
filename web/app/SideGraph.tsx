// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Meta's side graph (sprint 296; plan PLAN-2026-11-04-shell-to-react-r5.md, D3): the stream's spans
// along the seq axis, one lane for the model, one per tool by name, one for the turn ends. A click
// on a segment lights its seq, as a click on its row does. The lane names are drawn twice: hidden
// in the scrolling track, to size it, and over it, fixed at the left, so they stay in view as the
// graph scrolls. Sprint 724: the lanes come from `StreamIndex` (web/views/stream_index_view.ts),
// built from the envelopes a frame appended; a segment's place is a fraction of the axis the track
// holds in `--seq-span`, so a frame that moves the axis changes one property and not every
// segment's style, and a lane that did not change is not drawn again. Styles are the side block's
// in the dc-runtime template (`web/reveal.html` at `d4322e1`); the lanes come from
// web/views/stream_lanes.ts, the record from web/app/state/stream.ts, the selection from
// web/app/state/meta.ts.

import * as React from "react";
import { memo, useSyncExternalStore } from "react";
import type { SideLane, SideSeg } from "../views/stream_lanes";
import { streamIndexFor } from "../views/stream_index_view";
import { stream } from "./state/stream";
import { meta, pickSeq } from "./state/meta";
import { stopFollowingStream } from "../reveal/follow_bottom";
import { SeqSelectedHow } from "../vocabulary/signals.gen";
import "../surface/hover.css";

const LIT = "#9db8d6";
const lanesCol: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 9,
  fontSize: 11,
};
const laneRow: React.CSSProperties = { display: "flex", alignItems: "center", gap: 10 };

/** The meta view ties the graph's scroll to the stream's (web/app/MetaView.tsx). */
export interface SideGraphProps {
  scrollRef: React.Ref<HTMLDivElement>;
  onScroll(el: HTMLDivElement): void;
  paneId: number;
}

/** A segment's left edge and width as fractions of the axis, from the axis's own `--seq-span` (the
 * seqs from the first row to the last). */
function box(sg: SideSeg, first: number): React.CSSProperties {
  return {
    left: `calc(${sg.from - first} / var(--seq-span) * 100%)`,
    width: `calc(${sg.to - sg.from} / var(--seq-span) * 100%)`,
  };
}

interface LaneProps {
  lane: SideLane;
  first: number;
  sel: number | null;
  paneId: number;
}

/** One lane's track. A lane the index kept (the tool lanes, the turn ends) is the same object frame
 * to frame, so React leaves it. */
const LaneTrack = memo(function LaneTrack({
  lane,
  first,
  sel,
  paneId,
}: LaneProps): React.ReactElement {
  return (
    <div data-side-lane={lane.label} style={laneRow}>
      <span
        style={{
          width: 92,
          flex: "none",
          visibility: "hidden",
          whiteSpace: "nowrap",
          overflow: "hidden",
        }}
      >
        {lane.label}
      </span>
      <div style={{ position: "relative", flex: 1, height: 12 }}>
        {lane.segs.map((sg) => (
          <div
            key={sg.seq + ":" + sg.from}
            className="hover-side-seg"
            onClick={(ev) => {
              if (sel !== sg.seq) stopFollowingStream(ev.currentTarget);
              pickSeq(sg.seq, paneId, SeqSelectedHow.SIDE_GRAPH);
            }}
            title={"seq " + sg.seq + " — click to inspect"}
            style={{
              position: "absolute",
              ...box(sg, first),
              top: 1,
              height: 10,
              borderRadius: 2,
              background: sel === sg.seq ? LIT : sg.base,
              cursor: "pointer",
            }}
          />
        ))}
      </div>
    </div>
  );
});

const LaneLabel = memo(function LaneLabel({ lane }: { lane: SideLane }): React.ReactElement {
  return (
    <div style={laneRow}>
      <span
        style={{
          color: lane.color,
          whiteSpace: "nowrap",
          overflow: "hidden",
          textShadow: "0 0 6px #1a1c20,0 0 10px #1a1c20,0 0 3px #1a1c20",
        }}
      >
        {lane.label}
      </span>
      <div style={{ width: 1, height: 12, flex: "none" }} />
    </div>
  );
});

export function SideGraph({ scrollRef, onScroll, paneId }: SideGraphProps): React.ReactElement {
  const st = useSyncExternalStore(stream.subscribe, stream.getSnapshot);
  const sel = useSyncExternalStore(meta.subscribe, meta.getSnapshot).sel;
  // The envelopes array grows in place (sprint 723): the index reads what was appended since it
  // last read.
  const index = streamIndexFor(st.envelopes);
  const lanes = index.sideLanes();
  const axis = index.axis();
  const span = { "--seq-span": axis.last - axis.first } as React.CSSProperties;
  return (
    <div
      style={{
        position: "relative",
        borderBottom: "1px solid rgba(255,255,255,.055)",
        flex: "none",
      }}
    >
      <div
        data-side-scroll="1"
        ref={scrollRef}
        onScroll={(ev) => onScroll(ev.currentTarget)}
        style={{ background: "#1a1c20", padding: "12px 16px 14px", overflowX: "auto" }}
      >
        <div style={{ minWidth: 540, ...span }}>
          <div style={{ display: "flex", fontSize: 11, color: "#62676f", marginBottom: 10 }}>
            <span>seq {axis.first}</span>
            <span
              style={{
                flex: 1,
                borderBottom: "1px dashed rgba(255,255,255,.12)",
                margin: "0 8px 5px",
              }}
            />
            <span>{axis.last}</span>
          </div>
          <div style={lanesCol}>
            {lanes.map((ln, at) => (
              <LaneTrack key={at} lane={ln} first={axis.first} sel={sel} paneId={paneId} />
            ))}
          </div>
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          left: 16,
          top: 12,
          bottom: 14,
          pointerEvents: "none",
          overflow: "hidden",
        }}
      >
        <div style={{ display: "flex", fontSize: 11, marginBottom: 10, visibility: "hidden" }}>
          <span>seq 214</span>
        </div>
        <div style={lanesCol}>
          {lanes.map((ln, at) => (
            <LaneLabel key={at} lane={ln} />
          ))}
        </div>
      </div>
    </div>
  );
}
