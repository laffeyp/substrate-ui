// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import type { Page } from "playwright";
import { PaneDrawnConnection } from "../../web/vocabulary/signals.gen";
import { paneState, sendFromPane, splitLargest, startAttach } from "../library/pane_driving";
import { READ_BOUND, pollUntil, type Steps } from "../library/step_verdicts";
import { ATTACH_BOUND, type Session, type TurnStart } from "../library/streaming_sessions";

/** The session panes, in panes `first` and up, one stream each, then every session's turn running.
 *  library/streaming_sessions.ts startStreams numbers its panes from 1. */
export async function streamPanes(
  win: Page,
  api: Session,
  sessions: string[],
  first: number,
  turns: TurnStart,
  steps: Steps,
): Promise<void> {
  for (let index = 0; index < sessions.length; index++) {
    const pane = first + index;
    await splitLargest(win, pane);
    await startAttach(win, pane, sessions[index]);
    await steps.step(`pane ${pane} stream attached`, ATTACH_BOUND, async () => {
      await pollUntil(
        `pane ${pane} connected`,
        ATTACH_BOUND,
        () => paneState(win, pane),
        (state) =>
          state?.sessionId === sessions[index] &&
          state.connection === String(PaneDrawnConnection.CONNECTED),
      );
    });
  }
  const panes = sessions.map((_, index) => first + index);
  const before = await Promise.all(panes.map((pane) => paneState(win, pane)));
  if (turns === "node") {
    // POST /turn answers when the turn parks, which is after the five minutes the script runs: not
    // awaited.
    for (const id of sessions)
      void api.post(`/api/session/${id}/turn`, { text: "run the script" }).catch(() => undefined);
  } else {
    for (const pane of panes)
      await steps.step(`pane ${pane} sends its message`, READ_BOUND, () =>
        sendFromPane(win, pane, "run the script"),
      );
  }
  for (const [index, pane] of panes.entries()) {
    await steps.step(`pane ${pane} receives its streaming turn`, ATTACH_BOUND, async () => {
      await pollUntil(
        `pane ${pane} envelopes grow`,
        ATTACH_BOUND,
        () => paneState(win, pane),
        (state) => (state?.envelopes ?? 0) >= (before[index]?.envelopes ?? 0) + 5,
      );
    });
  }
}
