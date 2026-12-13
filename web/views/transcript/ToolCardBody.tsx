// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import * as React from "react";
import type { TranscriptRow } from "../../controller";
import type { ToolView } from "../../display_settings/tool_view";
import { ProgressStream, TERMINAL_MAX } from "./ProgressStream";
import { TerminalText, ToolText } from "./ToolText";
import { argFormat, needsTerminal, outputFormat, shellResult, splitArg } from "./tool_text_format";

const hasResultText = (r: TranscriptRow | undefined) =>
  !!r && typeof r.output === "string" && r.output.length > 0;

interface Props {
  call: TranscriptRow;
  result?: TranscriptRow | undefined;
  toolView: ToolView;
  progressText: string;
  progressEof: boolean;
  droppedLines: number;
  streamingShow: boolean;
  status: string;
}

const ToolCardBodyInner: React.FC<Props> = ({
  call,
  result,
  toolView,
  progressText,
  progressEof,
  droppedLines,
  streamingShow,
  status,
}) => {
  const toolRunning = !result;
  const toolName = call.toolName ?? "";
  // Sprint 511: an edit's old text before its new, whatever order the record's keys arrive in (they
  // arrive sorted, so a Claude Code Edit read new_string first). `at` is the arg's index in the
  // call, for its format.
  const rows = (call.args ?? []).map((value, at) => ({ at, v: value }));
  const oldAt = rows.findIndex((r) => splitArg(r.v).key === "old_string");
  const newAt = rows.findIndex((r) => splitArg(r.v).key === "new_string");
  if (oldAt > newAt && newAt >= 0) [rows[oldAt], rows[newAt]] = [rows[newAt], rows[oldAt]];
  const argList = rows.map((row, index) => ({ i: `[${index}]`, v: row.v, at: row.at }));

  // Output shows when the tool is not running and either there was no stream or the stream has
  // sealed with eof.
  const hasResult = !toolRunning && (!streamingShow || progressEof);
  const outputText = result?.output ?? "";
  // Sprint 505: a kernel bash result, `{exit, stdout, stderr}`, drawn as what the command printed.
  const shell = React.useMemo(
    () => (hasResultText(result) ? shellResult(toolName, outputText) : null),
    [toolName, outputText, result],
  );
  const errorText = result?.error ?? "";
  const hasError = !!errorText;

  // Sprint 517: the plain presentation's content. A write or edit's body text first (old before
  // new, sprint 511's order in `rows`), then the output: the stream's text while the tool runs, the
  // result's when it lands — one block across the boundary. The kernel's bash result caps stdout at
  // 8,000 bytes (tools.py _BASH_STDOUT_BYTES) while the stream carried it all, so a stream longer
  // than the result's stdout is kept, and the result's stderr, exit and truncation note append.
  const plainBodies = argList
    .map((a) => ({
      key: a.i,
      text: splitArg(a.v).value,
      format: argFormat(toolName, call.args ?? [], a.at),
    }))
    .filter((b) => b.format.kind === "code");
  const resultStdout = shell?.stdout ?? outputText;
  const keptStream =
    hasResult && streamingShow && progressText.length > resultStdout.length ? progressText : null;
  const cutNote =
    keptStream && shell ? (/\[bash: stdout cut[^\]]*\]/.exec(shell.stdout)?.[0] ?? null) : null;
  let plainOutput: React.ReactNode = null;
  if (!hasResult) {
    plainOutput = progressText ? (
      needsTerminal(progressText) && progressText.length <= TERMINAL_MAX ? (
        <TerminalText text={progressText} />
      ) : (
        progressText
      )
    ) : null;
  } else if (keptStream) {
    plainOutput = (
      <>
        {needsTerminal(keptStream) && keptStream.length <= TERMINAL_MAX ? (
          <TerminalText text={keptStream} />
        ) : (
          keptStream
        )}
        {shell?.stderr ? (
          <>
            <div data-tool-stderr="1" style={{ color: "#62676f", marginTop: 6 }}>
              stderr
            </div>
            <ToolText text={shell.stderr} format={{ kind: "text" }} />
          </>
        ) : null}
        {shell && shell.exit !== null && shell.exit !== 0 ? (
          <div data-tool-exit={String(shell.exit)} style={{ color: "#c26058", marginTop: 6 }}>
            exit {shell.exit}
          </div>
        ) : null}
        {cutNote ? <div style={{ color: "#62676f", marginTop: 6 }}>{cutNote}</div> : null}
      </>
    );
  } else if (shell) {
    plainOutput = (
      <>
        {shell.stdout ? (
          <ToolText
            text={shell.stdout}
            format={outputFormat(toolName, call.args ?? [], shell.stdout)}
          />
        ) : null}
        {shell.stderr ? (
          <>
            <div data-tool-stderr="1" style={{ color: "#62676f", marginTop: shell.stdout ? 6 : 0 }}>
              stderr
            </div>
            <ToolText text={shell.stderr} format={{ kind: "text" }} />
          </>
        ) : null}
        {shell.exit !== null && shell.exit !== 0 ? (
          <div data-tool-exit={String(shell.exit)} style={{ color: "#c26058", marginTop: 6 }}>
            exit {shell.exit}
          </div>
        ) : null}
      </>
    );
  } else {
    plainOutput = outputText ? (
      <ToolText text={outputText} format={outputFormat(toolName, call.args ?? [], outputText)} />
    ) : null;
  }

  return (
    <>
      {toolView === "text" ? (
        (plainBodies.length > 0 || plainOutput !== null || hasError) && (
          <div
            data-tool-plain="1"
            data-dropped-lines={droppedLines > 0 ? String(droppedLines) : undefined}
            style={{
              margin: "2px 0 8px 24px",
              background: "#1a1c20",
              borderRadius: 5,
              padding: "8px 12px",
              maxHeight: 220,
              overflow: "auto",
              fontFamily: "ui-monospace,'SF Mono',Menlo,monospace",
              fontSize: 11,
              lineHeight: 1.7,
              color: "#b9bec5",
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
            }}
          >
            {droppedLines > 0 ? (
              <div style={{ color: "#62676f", fontSize: 11, marginBottom: 4 }}>
                {droppedLines} earlier lines not shown
              </div>
            ) : null}
            {plainBodies.map((b) => (
              <ToolText key={b.key} text={b.text} format={b.format} />
            ))}
            {plainOutput}
            {hasError ? (
              <div style={{ marginTop: 6, color: "#c26058" }}>error {errorText}</div>
            ) : null}
          </div>
        )
      ) : toolView === "raw" ? (
        (plainBodies.length > 0 || plainOutput !== null || hasError) && (
          // Sprint 538 — the plain terminal column
          // (RESEARCH-2026-11-20-tool-output-text-presentation-r2). No box, no status chip, no
          // caret: the command preview above clamps to three lines closed and shows in full open
          // (the clamp lifts in place — the command is not drawn again here), and this holds only
          // its output, on the pane ground. Clicking the command toggles open/closed. The ANSI
          // model and the sprints-505–512 language/diff/grep formatting are reused unchanged.
          <div
            data-tool-raw="1"
            data-dropped-lines={droppedLines > 0 ? String(droppedLines) : undefined}
            style={{
              // The output takes the transcript's base text size, like the other text — no 11px
              // override.
              margin: "2px 0 8px 24px",
              fontFamily: "ui-monospace,'SF Mono',Menlo,monospace",
              lineHeight: 1.7,
              color: "#b9bec5",
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
            }}
          >
            {droppedLines > 0 ? (
              <div style={{ color: "#62676f", fontSize: 11, marginBottom: 4 }}>
                {droppedLines} earlier lines not shown
              </div>
            ) : null}
            {plainBodies.map((b) => (
              <ToolText key={b.key} text={b.text} format={b.format} />
            ))}
            {plainOutput}
            {hasError ? (
              <div style={{ marginTop: 6, color: "#c26058" }}>error {errorText}</div>
            ) : null}
          </div>
        )
      ) : (
        <div
          data-tool-card-body="1"
          style={{
            margin: "6px 0 8px 24px",
            background: "#26292e",
            borderRadius: "0 0 6px 6px",
            padding: "10px 14px",
            fontFamily: "ui-monospace,'SF Mono',Menlo,monospace",
            fontSize: 11,
            lineHeight: 1.7,
            color: "#b9bec5",
          }}
        >
          <div style={{ color: "#62676f" }}>args</div>
          {argList.map((argRow) => {
            const index = argRow.at;
            // Sprint 505: a command as shell, a file's body as that file's code; a short plain
            // value stays on its line.
            const format = argFormat(toolName, call.args ?? [], index);
            const { key, value } = splitArg(argRow.v);
            if (format.kind === "text" && !value.includes("\n")) {
              return (
                <div key={argRow.i} style={{ color: "#b9bec5" }}>
                  {argRow.i} <span style={{ color: "#e2e5e9" }}>{argRow.v}</span>
                </div>
              );
            }
            return (
              <div key={argRow.i} data-tool-arg={String(index)} style={{ color: "#b9bec5" }}>
                {argRow.i} {key ? <span style={{ color: "#62676f" }}>{key}</span> : null}
                <div
                  style={{
                    background: "#1a1c20",
                    borderRadius: 5,
                    padding: "6px 12px",
                    margin: "2px 0 4px",
                    maxHeight: 220,
                    overflow: "auto",
                    color: "#d7dade",
                  }}
                >
                  <ToolText text={value} format={format} />
                </div>
              </div>
            );
          })}
          {toolView === "compact" ? (
            // Compact: one box. plainOutput is the live stream while the command runs and the
            // stream-or-result once it lands, so the stream IS the output — no separate streaming
            // box and result box.
            plainOutput !== null ? (
              <>
                <div style={{ marginTop: 8, color: "#62676f" }}>output</div>
                <div
                  data-tool-compact-output="1"
                  style={{
                    background: "#1a1c20",
                    borderRadius: 5,
                    padding: "8px 12px",
                    maxHeight: 220,
                    overflow: "auto",
                    color: "#9aa0a8",
                  }}
                >
                  {droppedLines > 0 ? (
                    <div style={{ color: "#62676f", fontSize: 11, marginBottom: 4 }}>
                      {droppedLines} earlier lines not shown
                    </div>
                  ) : null}
                  {plainOutput}
                </div>
              </>
            ) : null
          ) : (
            <>
              {streamingShow ? (
                <ProgressStream
                  progressText={progressText}
                  eof={progressEof}
                  droppedLines={droppedLines}
                />
              ) : null}
              {hasResult ? (
                <>
                  <div style={{ marginTop: 8, color: "#62676f" }}>output</div>
                  <div
                    style={{
                      background: "#1a1c20",
                      borderRadius: 5,
                      padding: "8px 12px",
                      maxHeight: 220,
                      overflow: "auto",
                      color: "#9aa0a8",
                    }}
                  >
                    {shell ? (
                      <>
                        <ToolText
                          text={shell.stdout}
                          format={outputFormat(toolName, call.args ?? [], shell.stdout)}
                        />
                        {shell.stderr ? (
                          <>
                            <div
                              data-tool-stderr="1"
                              style={{ color: "#62676f", marginTop: shell.stdout ? 6 : 0 }}
                            >
                              stderr
                            </div>
                            <ToolText text={shell.stderr} format={{ kind: "text" }} />
                          </>
                        ) : null}
                        {shell.exit !== null && shell.exit !== 0 ? (
                          <div
                            data-tool-exit={String(shell.exit)}
                            style={{ color: "#c26058", marginTop: 6 }}
                          >
                            exit {shell.exit}
                          </div>
                        ) : null}
                      </>
                    ) : (
                      <ToolText
                        text={outputText}
                        format={outputFormat(toolName, call.args ?? [], outputText)}
                      />
                    )}
                  </div>
                </>
              ) : null}
            </>
          )}
          {hasError ? (
            <div style={{ marginTop: 6, color: "#c26058" }}>error {errorText}</div>
          ) : null}
          <div style={{ color: "#4a4e55", marginTop: 6 }}>
            call_id {call.callId ?? ""} · step {call.toolStep ?? ""} · {status} ·{" "}
            {outputText.length} bytes
          </div>
        </div>
      )}
    </>
  );
};

export const ToolCardBody = React.memo(ToolCardBodyInner);
