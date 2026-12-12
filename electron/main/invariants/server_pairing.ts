// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey

import { Signal } from "../../signals.gen";
import { broken, paneOf, type Broken, type CheckedRecord } from "./checked_record";

const NOT_THE_SERVERS = new Set(["network", "json_parse"]);

const REFUSAL_AREA: Partial<Record<string, string>> = {
  [Signal.SESSION_OPEN_REFUSED]: "session",
  [Signal.TURN_REFUSED]: "turn",
};

const PAIRED_WITH_THE_SERVERS: ReadonlySet<string> = new Set([
  Signal.SESSION_OPEN_ACKED,
  Signal.TURN_ACK,
  Signal.SESSION_OPEN_REFUSED,
  Signal.TURN_REFUSED,
]);

/** True for a window's record that S7, S8 or S9 counts against the server's, so the server's
 * records so far must be
 *  seen before it is. */
export const pairedWithServer = (record: CheckedRecord): boolean =>
  record.process === "window" && PAIRED_WITH_THE_SERVERS.has(record.name);

const bump = (counts: Map<string, number>, key: string): number => {
  const count = (counts.get(key) ?? 0) + 1;
  counts.set(key, count);
  return count;
};

export interface ServerPairing {
  hasPort: (port: unknown) => boolean;
  countServer: (record: CheckedRecord, tag: Signal | null) => void;
  checkWindow: (record: CheckedRecord, tag: Signal | null, out: Broken[]) => void;
}

export function createServerPairing(recent: readonly CheckedRecord[]): ServerPairing {
  const serverPorts = new Set<unknown>();
  const created = new Map<string, number>();
  const acked = new Map<string, number>();
  const accepted = new Map<string, number>();
  const turnAcks = new Map<string, number>();
  const serverRefused = new Map<string, number>();
  const windowRefused = new Map<string, number>();

  function countServer(record: CheckedRecord, tag: Signal | null): void {
    const payload = record.payload ?? {};
    const sessionId = String(payload.session_id);
    if (tag === Signal.SERVER_STARTED) {
      serverPorts.add(payload.port);
    }
    if (tag === Signal.SESSION_CREATED) {
      bump(created, sessionId);
    }
    if (tag === Signal.TURN_ACCEPTED) {
      bump(accepted, sessionId);
    }
    if (tag === Signal.API_REFUSED) {
      bump(serverRefused, String(payload.area));
    }
  }

  function checkOpenAck(record: CheckedRecord, out: Broken[]): void {
    const payload = record.payload ?? {};
    const sessionId = String(payload.session_id);
    const windowAcks = bump(acked, sessionId);
    if (windowAcks > 1 || created.get(sessionId) !== 1) {
      const state = {
        pane_id: paneOf(record),
        session_id: payload.session_id,
        window_acks: windowAcks,
        server_created: created.get(sessionId) ?? 0,
      };
      out.push(broken("S7", record.window_id, state, recent));
    }
  }

  function checkTurnAck(record: CheckedRecord, out: Broken[]): void {
    const payload = record.payload ?? {};
    const sessionId = String(payload.session_id);
    const windowAcks = bump(turnAcks, sessionId);
    if (windowAcks > (accepted.get(sessionId) ?? 0)) {
      const state = {
        pane_id: paneOf(record),
        session_id: payload.session_id,
        window_acks: windowAcks,
        server_accepted: accepted.get(sessionId) ?? 0,
      };
      out.push(broken("S8", record.window_id, state, recent));
    }
  }

  function checkRefusal(record: CheckedRecord, out: Broken[]): void {
    const payload = record.payload ?? {};
    const area = REFUSAL_AREA[record.name];
    if (!area || NOT_THE_SERVERS.has(String(payload.failure_class))) {
      return;
    }
    const windowRefusals = bump(windowRefused, area);
    if (windowRefusals > (serverRefused.get(area) ?? 0)) {
      const state = {
        pane_id: paneOf(record),
        area,
        failure_class: payload.failure_class,
        window_refusals: windowRefusals,
        server_refusals: serverRefused.get(area) ?? 0,
      };
      out.push(broken("S9", record.window_id, state, recent));
    }
  }

  function checkWindow(record: CheckedRecord, tag: Signal | null, out: Broken[]): void {
    if (tag === Signal.SESSION_OPEN_ACKED) {
      checkOpenAck(record, out);
    }
    if (tag === Signal.TURN_ACK) {
      checkTurnAck(record, out);
    }
    checkRefusal(record, out);
  }

  return { hasPort: (port) => serverPorts.has(port), countServer, checkWindow };
}
