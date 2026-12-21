// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The window's areas in their places: the top bar, then the panes, the meta view, the editor or a
// page, then the footer, with the dialogs, the context menu and the first-run window over them. An
// error in one area is caught at its edge, and the others go on.

import * as React from "react";
import { EditorArea } from "../editor/EditorArea";
import { emit as emitSignal } from "../instrumentation/signal_emitter";
import { LOOK, transcriptVars } from "../surface/appearance/look";
import { transcriptTypeStyle } from "../surface/appearance/terminal_typography";
import { setFindScope } from "../surface/find";
import { FindBar } from "../surface/FindBar";
import { InputBar } from "../surface/input/InputBar";
import { fontSize, settings } from "../surface/viewer_settings";
import { BackgroundTaskRows } from "../views/BackgroundTaskRows";
import { MetaView } from "../views/MetaView";
import { SessionBarLine } from "../views/SessionBarLine";
import { TranscriptView } from "../views/transcript/TranscriptView";
import { Signal, WindowFaultedSource } from "../vocabulary/signals.gen";
import { ContextMenu } from "./ContextMenu";
import { Dialogs } from "./Dialogs";
import { ErrorBoundary } from "./ErrorBoundary";
import { FirstRun } from "./FirstRun";
import { Footer } from "./Footer";
import { pageOf, Surface, type Page, type ViewState } from "./open_view";
import { AssayPage } from "./pages/AssayPage";
import { RecordsPage } from "./pages/RecordsPage";
import { StudioPage } from "./pages/StudioPage";
import { PanesView } from "./PanesView";
import { TopBar } from "./TopBar";
import "./window.css";

function noteFault(area: string, error: Error): void {
  emitSignal(Signal.WINDOW_FAULTED, {
    error_type: error?.name || "non-error",
    source: WindowFaultedSource.ERROR,
    where: "ErrorBoundary",
    area,
  });
}

function Area({ name, children }: { name: string; children: React.ReactNode }): React.ReactElement {
  return (
    <ErrorBoundary area={name} onError={noteFault}>
      {children}
    </ErrorBoundary>
  );
}

function MetaTranscript({
  paneId,
  transcriptSize,
}: {
  paneId: number;
  transcriptSize: number;
}): React.ReactElement {
  const { look, scheme, terminalType } = settings.getSnapshot();
  return (
    <div
      onClick={() => setFindScope("transcript")}
      style={{
        flex: 1,
        overflowY: "auto",
        overflowX: "hidden",
        padding: "20px 26px",
        minWidth: 0,
        ...transcriptTypeStyle(transcriptSize, LOOK[look].metaLineHeight),
        ...transcriptVars(LOOK[look], scheme, terminalType),
      }}
    >
      <Area name="transcript">
        <div key={paneId} data-vm-transcript-mount="reveal" data-pane-id={String(paneId)}>
          <div data-vm-atom-root="reveal" data-pane-id={String(paneId)}>
            <TranscriptView paneId={paneId} view="reveal" />
          </div>
        </div>
      </Area>
    </div>
  );
}

function MetaArea({
  paneId,
  split,
  transcriptSize,
}: {
  paneId: number;
  split: number;
  transcriptSize: number;
}): React.ReactElement {
  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
      <div style={{ flex: 1, display: "flex", minHeight: 0, position: "relative" }}>
        <div
          style={{
            flex: split.toFixed(3) + " 1 0%",
            display: "flex",
            flexDirection: "column",
            minWidth: 0,
            background: "#212327",
          }}
        >
          <div data-view="meta" data-pane-id={String(paneId)} style={{ flex: "none" }}>
            <FindBar view="meta" />
          </div>
          <MetaTranscript paneId={paneId} transcriptSize={transcriptSize} />
          <div data-view="meta" data-pane-id={String(paneId)} style={{ flex: "none" }}>
            <SessionBarLine paneId={paneId} view="meta" />
          </div>
          <div data-view="meta" data-pane-id={String(paneId)} style={{ flex: "none" }}>
            <BackgroundTaskRows paneId={paneId} view="meta" />
          </div>
          <div
            data-view="meta"
            data-pane-id={String(paneId)}
            style={{ flex: "none", padding: "12px 26px 18px" }}
          >
            <InputBar paneId={paneId} />
          </div>
        </div>
        <Area name="meta">
          <MetaView key={paneId} paneId={paneId} />
        </Area>
      </div>
    </div>
  );
}

function OpenPage({ page }: { page: Page | null }): React.ReactElement {
  return (
    <>
      {page === Surface.Records && (
        <Area name="records">
          <div
            data-app-mount="records"
            style={{ flex: 1, overflow: "auto", background: "#212327", padding: "22px 22px" }}
          >
            <RecordsPage />
          </div>
        </Area>
      )}
      {page === Surface.Assay && (
        <Area name="assays">
          <div
            data-app-mount="assays"
            style={{ flex: 1, overflow: "auto", background: "#212327", padding: "20px 40px" }}
          >
            <AssayPage />
          </div>
        </Area>
      )}
      {page === Surface.Studio && (
        <Area name="studio">
          <StudioPage />
        </Area>
      )}
    </>
  );
}

export function WindowAreas({
  open,
  paneId,
  sessionId,
  workspace,
  shape,
  metaSplit,
  defaultFontSize,
}: {
  open: ViewState;
  paneId: number;
  sessionId: string;
  workspace: string | null;
  shape: string | null;
  metaSplit: number;
  defaultFontSize: number;
}): React.ReactElement {
  const transcriptSize = fontSize(defaultFontSize);
  return (
    <div
      style={{
        height: "100vh",
        display: "flex",
        flexDirection: "column",
        background: "#212327",
        color: "#b9bec5",
        fontFamily: "ui-monospace,'SF Mono',Menlo,Consolas,monospace",
        fontSize: 13,
        overflow: "hidden",
      }}
    >
      <div style={{ flex: "none", minWidth: 0 }}>
        <TopBar />
      </div>
      {open.view === "panes" && <PanesView />}
      {open.view === "meta" && (
        <MetaArea paneId={paneId} split={metaSplit} transcriptSize={transcriptSize} />
      )}
      {open.view === "editor" && (
        <Area name="editor">
          <EditorArea
            key={paneId}
            paneId={paneId}
            fontSize={transcriptSize}
            sessionId={sessionId}
            workspace={workspace}
            shape={shape}
          />
        </Area>
      )}
      <OpenPage page={pageOf(open)} />
      <div style={{ flex: "none" }}>
        <Footer />
      </div>
      <Dialogs defaultFontSize={defaultFontSize} />
      <ContextMenu />
      <FirstRun />
    </div>
  );
}
