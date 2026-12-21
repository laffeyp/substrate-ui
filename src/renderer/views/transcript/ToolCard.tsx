// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// Sprint 074 — tool card: a header and an expandable body, as the dc-runtime page drew one. Local
// `useState({ open })` per card, keyed on callId; it opens on `toolRunning` alone (streaming does
// not drive visibility); an explicit `false` closes it even against that. The body carries
// `data-tool-card-body="1"` so the sprint 075 caret-pin harness can select it.

import * as React from "react";
import type { TranscriptRow } from "../../controller";
import {
  defaultOpen,
  getToolOutputMode,
  subscribeToolOutputMode,
  type ToolOutputState,
} from "../../display_settings/tool_output_mode";
import { getToolView, subscribeToolView, type ToolView } from "../../display_settings/tool_view";
import { emit as emitSignal } from "../../instrumentation/signal_emitter";
import { Signal } from "../../vocabulary/signals.gen";
import { SummaryText } from "./ToolText";
import { formatShellCommand, summaryOf } from "./tool_text_format";
import { ToolCardBody } from "./ToolCardBody";

function useToolView(): ToolView {
  return React.useSyncExternalStore(subscribeToolView, getToolView, getToolView);
}

function useToolOutputMode(): ToolOutputState {
  return React.useSyncExternalStore(subscribeToolOutputMode, getToolOutputMode, getToolOutputMode);
}

interface Props {
  call: TranscriptRow;
  result?: TranscriptRow | undefined;
  progressText: string;
  progressEof: boolean;
  droppedLines: number;
  streamingShow: boolean;
  onDescend?: (recordRoot: string) => void;
  paneId?: number | undefined;
  sessionId?: string | null;
}

const SUMMARY_LINES = 3;

function statusColor(toolRunning: boolean, failed: boolean): string {
  if (toolRunning) return "#7fb3b8";
  if (failed) return "#c26058";
  return "#9aa0a8";
}

const openByCallId: Map<string, { open: boolean; generation: number }> = new Map();

const ToolCardInner: React.FC<Props> = ({
  call,
  result,
  progressText,
  progressEof,
  droppedLines,
  streamingShow,
  onDescend,
  paneId,
  sessionId,
}) => {
  const toolRunning = !result;
  const failed = result?.toolOk === false;
  const callId = call.callId ?? "";
  const openKey = call.callKey ?? callId;
  const toggle = useToolOutputMode();
  const toolView = useToolView();
  const seeded = openKey ? openByCallId.get(openKey) : undefined;
  const initialOpen =
    seeded !== undefined && seeded.generation === toggle.generation
      ? seeded.open
      : defaultOpen(toggle.mode, toolRunning);
  const [isOpen, setIsOpen] = React.useState<boolean>(initialOpen);
  const seenGeneration = React.useRef(toggle.generation);
  React.useEffect(() => {
    if (seenGeneration.current === toggle.generation) return;
    seenGeneration.current = toggle.generation;
    setIsOpen(defaultOpen(toggle.mode, toolRunning));
  }, [toggle.generation, toggle.mode, toolRunning]);
  const shown = React.useRef(isOpen);
  shown.current = isOpen;
  const onDetailsToggle = React.useCallback(
    (event: React.SyntheticEvent<HTMLDetailsElement>) => {
      const next = event.currentTarget.open;
      if (next !== shown.current && paneId !== undefined) {
        emitSignal(
          Signal.TOOL_CARD_TOGGLED,
          {
            pane_id: paneId,
            session_id: sessionId ?? null,
            seq: typeof call.seq === "number" ? call.seq : null,
            open: next,
          },
          { pane_id: paneId },
        );
      }
      setIsOpen(next);
      if (openKey) openByCallId.set(openKey, { open: next, generation: toggle.generation });
    },
    [openKey, toggle.generation, paneId, sessionId, call.seq],
  );

  const toolName = call.toolName ?? "";
  const summary = summaryOf(toolName, call.args ?? []);
  const previewText =
    toolView === "raw" && summary.format === "shell"
      ? formatShellCommand(summary.text)
      : summary.text;
  const clampLines = toolView === "compact" ? 1 : SUMMARY_LINES;
  const status = toolRunning ? "running" : failed ? "err · " + (result?.error ?? "") : "ok";
  const cardCaret = isOpen ? "▾" : "▸";

  let descendPath: string | null = null;
  if (result && result.output && typeof result.output === "string") {
    try {
      const parsed = JSON.parse(result.output);
      if (parsed && typeof parsed.child_root === "string") descendPath = parsed.child_root;
    } catch (_) {}
  }
  const descendShow = !!descendPath;
  const onDescendClick = React.useCallback(
    (event: React.MouseEvent) => {
      event.stopPropagation();
      if (descendPath && onDescend) onDescend(descendPath);
    },
    [descendPath, onDescend],
  );

  return (
    <details
      open={isOpen}
      onToggle={onDetailsToggle}
      style={{ display: "inline-block", verticalAlign: "top", width: "calc(100% - 24px)" }}
    >
      <summary
        data-tool-summary="1"
        style={{
          cursor: "pointer",
          listStyle: "none",
          display: "flex",
          alignItems: "flex-end",
          maxWidth: "calc(100% - 24px)",
          verticalAlign: "top",
        }}
      >
        <span
          data-tool-preview="1"
          style={
            toolView === "raw" && isOpen
              ? {
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                  minWidth: 0,
                  flex: "0 1 auto",
                  paddingLeft: `${toolName.length + 1}ch`,
                  textIndent: `-${toolName.length + 1}ch`,
                }
              : toolView === "raw"
                ? {
                    display: "-webkit-box",
                    WebkitBoxOrient: "vertical",
                    WebkitLineClamp: SUMMARY_LINES,
                    overflow: "hidden",
                    whiteSpace: "pre-wrap",
                    overflowWrap: "anywhere",
                    minWidth: 0,
                    flex: "0 1 auto",
                    paddingLeft: `${toolName.length + 1}ch`,
                    textIndent: `-${toolName.length + 1}ch`,
                  }
                : {
                    display: "-webkit-box",
                    WebkitBoxOrient: "vertical",
                    WebkitLineClamp: clampLines,
                    overflow: "hidden",
                    whiteSpace: "pre-wrap",
                    overflowWrap: "anywhere",
                    minWidth: 0,
                    flex: "0 1 auto",
                  }
          }
        >
          <span>
            <span
              style={{ color: "#9aa0a8", fontFamily: "ui-monospace,'SF Mono',Menlo,monospace" }}
            >
              {toolName}
            </span>{" "}
            <span style={{ fontFamily: "ui-monospace,'SF Mono',Menlo,monospace" }}>
              <SummaryText text={previewText} format={summary.format} />
            </span>
          </span>
        </span>
        {toolView === "raw" ? null : (
          <span
            data-tool-status="1"
            style={{
              flex: "none",
              marginLeft: 6,
              maxWidth: "40%",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            <span style={{ color: "#4a4e55" }}>{" · "}</span>
            <span
              style={{
                color: statusColor(toolRunning, failed),
                fontFamily: "ui-monospace,'SF Mono',Menlo,monospace",
              }}
            >
              {status}
            </span>
            <span style={{ color: "#4a4e55", marginLeft: 8 }}>{cardCaret}</span>
          </span>
        )}
      </summary>
      {descendShow ? (
        <span
          onClick={onDescendClick}
          style={{ cursor: "pointer", color: "#a08fc9", marginLeft: 8 }}
          title="descend into the child record — the pane's stream switches to the delegate's own envelopes"
        >
          · descend ⏎
        </span>
      ) : null}
      <ToolCardBody
        call={call}
        result={result}
        toolView={toolView}
        progressText={progressText}
        progressEof={progressEof}
        droppedLines={droppedLines}
        streamingShow={streamingShow}
        status={status}
      />
    </details>
  );
};

export const ToolCard = React.memo(ToolCardInner);
