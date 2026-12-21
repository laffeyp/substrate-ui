// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { PaneBoundHow, PickerLineEnteredLine, Signal } from "../../shared/signals.gen";
import { broken, type Broken, type CheckedRecord } from "./checked_record";

interface PaneState {
  armed: boolean;
  lastLine: unknown;
  awaitingBind: boolean;
  openRequested: boolean;
  session: unknown;
  editor: boolean;
  marks: Set<number>;
}

interface Hit {
  state: PaneState;
  record: CheckedRecord;
  tag: Signal | null;
  payload: Record<string, unknown>;
  paneId: number;
  broke: (rule: string, state: Record<string, unknown>) => void;
}

type Handler = (hit: Hit) => void;

const openEditor = (hit: Hit): void => {
  if (hit.state.editor) {
    hit.broke("S11", { pane_id: hit.paneId, editor_open: true, by: hit.record.name });
  }
  hit.state.editor = true;
};

const closeEditor = (hit: Hit): void => {
  if (!hit.state.editor) {
    hit.broke("S11", { pane_id: hit.paneId, editor_open: false, by: hit.record.name });
  }
  hit.state.editor = false;
  hit.state.marks.clear();
};

const outsideRun = (hit: Hit): boolean =>
  hit.record.name.startsWith("EDITOR_") &&
  hit.tag !== Signal.EDITOR_KEY_REFUSED &&
  hit.tag !== Signal.EDITOR_SAVED_FOR_SEND &&
  !hit.state.editor;

const editorRun = (hit: Hit): void => {
  if (hit.tag === Signal.EDITOR_OPENED) {
    openEditor(hit);
  } else if (hit.tag === Signal.EDITOR_CLOSED) {
    closeEditor(hit);
  } else if (outsideRun(hit)) {
    hit.broke("S11", { pane_id: hit.paneId, editor_open: false, by: hit.record.name });
  }
};

const mark = (hit: Hit): void => {
  const seq = Number(hit.payload.seq);
  if (hit.state.marks.has(seq)) {
    hit.broke("S10", { pane_id: hit.paneId, seq, marked: true, by: hit.record.name });
  }
  hit.state.marks.add(seq);
};

const resolveMark = (hit: Hit): void => {
  const seq = Number(hit.payload.seq);
  if (!hit.state.marks.has(seq)) {
    hit.broke("S10", { pane_id: hit.paneId, seq, marked: false, by: hit.record.name });
  }
  hit.state.marks.delete(seq);
};

const followMarks = (hit: Hit): void => {
  if (hit.tag === Signal.EDITOR_FOLLOW_MARKED) {
    mark(hit);
  } else if (
    hit.tag === Signal.EDITOR_FOLLOW_CONFIRMED ||
    hit.tag === Signal.EDITOR_FOLLOW_WITHDRAWN
  ) {
    resolveMark(hit);
  }
};

const disarm: Handler = ({ state }) => {
  state.armed = false;
  state.lastLine = null;
};

const arm: Handler = ({ state }) => {
  state.armed = true;
  state.lastLine = null;
};

const enterLine: Handler = ({ state, payload, paneId, broke }) => {
  if (!state.armed) {
    broke("S3", { pane_id: paneId, armed: false, line: payload.line });
  }
  state.lastLine = payload.line;
};

const commit: Handler = ({ state, record, paneId, broke }) => {
  if (state.lastLine !== PickerLineEnteredLine.TONE) {
    broke("S4", { pane_id: paneId, last_line: state.lastLine });
  }
  if (state.awaitingBind) {
    broke("S4", { pane_id: paneId, committed: true, bound: false, by: record.name });
  }
  state.awaitingBind = true;
};

const bind: Handler = ({ state, payload, paneId, broke }) => {
  if (state.awaitingBind && payload.how !== PaneBoundHow.PICKER) {
    broke("S4", { pane_id: paneId, committed: true, how: payload.how });
  }
  state.awaitingBind = false;
};

const request: Handler = ({ state }) => {
  state.openRequested = true;
};

const refuse: Handler = ({ state }) => {
  state.openRequested = false;
};

const ack: Handler = ({ state, payload, paneId, broke }) => {
  if (!state.openRequested) {
    broke("S6", { pane_id: paneId, open_requested: false });
  }
  state.openRequested = false;
  state.session = payload.session_id;
};

const attach: Handler = ({ state, payload }) => {
  state.session = payload.session_id;
};

const draw: Handler = ({ state, payload, paneId, broke }) => {
  const named = payload.session_id != null;
  if (state.session !== null && named && payload.session_id !== state.session) {
    broke("S5", {
      pane_id: paneId,
      pane_session: state.session,
      row_session: payload.session_id,
      seq: payload.seq,
    });
  }
};

const submit: Handler = ({ state, payload, paneId, broke }) => {
  if (payload.session_id !== state.session) {
    broke("S8", { pane_id: paneId, turn_session: payload.session_id, pane_session: state.session });
  }
};

const scroll: Handler = ({ payload, paneId, broke }) => {
  if (payload.following === true && payload.pinned === false && payload.at_bottom !== true) {
    broke("E8", {
      pane_id: paneId,
      following: payload.following,
      pinned: payload.pinned,
      at_bottom: payload.at_bottom,
    });
  }
};

const HANDLERS: Partial<Record<Signal, Handler>> = {
  [Signal.PANE_OPENED]: disarm,
  [Signal.PICKER_FOLDER_ARMED]: arm,
  [Signal.PICKER_FOLDER_DISARMED]: disarm,
  [Signal.PICKER_LINE_ENTERED]: enterLine,
  [Signal.PICKER_COMMITTED]: commit,
  [Signal.PANE_BOUND]: bind,
  [Signal.SESSION_OPEN_REQUESTED]: request,
  [Signal.SESSION_OPEN_REFUSED]: refuse,
  [Signal.SESSION_OPEN_ACKED]: ack,
  [Signal.SESSION_ATTACH_STARTED]: attach,
  [Signal.TRANSCRIPT_ROW_DRAWN]: draw,
  [Signal.TURN_SUBMITTED]: submit,
  [Signal.TRANSCRIPT_SCROLLED]: scroll,
};

export interface PaneRules {
  close: (record: CheckedRecord, key: string, paneId: number, out: Broken[]) => void;
  apply: (
    record: CheckedRecord,
    tag: Signal | null,
    key: string,
    paneId: number,
    out: Broken[],
  ) => void;
  endEditorRuns: (windowId: number | null) => void;
}

export function createPaneRules(recent: readonly CheckedRecord[]): PaneRules {
  const panes = new Map<string, PaneState>();

  function close(record: CheckedRecord, key: string, paneId: number, out: Broken[]): void {
    if (panes.get(key)?.awaitingBind) {
      const state = { pane_id: paneId, committed: true, bound: false, by: record.name };
      out.push(broken("S4", record.window_id, state, recent));
    }
    panes.delete(key);
  }

  function stateOf(key: string): PaneState {
    let state = panes.get(key);
    if (!state) {
      state = {
        armed: false,
        lastLine: null,
        awaitingBind: false,
        openRequested: false,
        session: null,
        editor: false,
        marks: new Set<number>(),
      };
      panes.set(key, state);
    }
    return state;
  }

  function apply(
    record: CheckedRecord,
    tag: Signal | null,
    key: string,
    paneId: number,
    out: Broken[],
  ): void {
    const broke = (rule: string, state: Record<string, unknown>): void => {
      out.push(broken(rule, record.window_id, state, recent));
    };
    const payload = record.payload ?? {};
    const hit: Hit = { state: stateOf(key), record, tag, payload, paneId, broke };
    editorRun(hit);
    followMarks(hit);
    if (tag !== null) {
      HANDLERS[tag]?.(hit);
    }
  }

  function endEditorRuns(windowId: number | null): void {
    for (const [key, state] of panes) {
      if (key.startsWith(`${windowId}:`)) {
        state.editor = false;
        state.marks.clear();
      }
    }
  }

  return { close, apply, endEditorRuns };
}
