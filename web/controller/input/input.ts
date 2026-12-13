// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The turns the person sends: the echo, the save before sending, the post and its acknowledgement,
// and the interrupt.

import { EnvelopeKind } from "../../vocabulary/envelope_kinds.gen";
import { Signal, TurnInterruptedTier } from "../../vocabulary/signals.gen";
import type { PaneView, ViewStore } from "../pane_view";
import type { SubstrateClient } from "../../transport/substrate_client";
import type {
  InputConfirmations,
  RecordEnvelope,
  TranscriptPort,
} from "../record_view/record_types";

export interface TurnAttachment {
  kind: string;
  label: string;
  ref: string;
  span?: number[];
  text?: string;
}

export interface SendTurnOptions {
  skill?: string;
  driverCommand?: boolean;
  attachments?: TurnAttachment[];
  onRefused?: () => void;
}

export interface SendPreconditions {
  ensureOpen(): Promise<void>;
  resumeIfEnded(): void;
  turnSent(): void;
}

/** What the step before a turn did. Every unsaved buffer is saved when a message is sent, before
 *  the model starts. `saved` counts the files written; `refused` holds each file the server would
 *  not write, with the server's own reason (a file changed since it was read, a file that is not
 *  UTF-8). */
export interface BeforeTurnResult {
  saved: number;
  refused: { path: string; why: string }[];
}
const NOTHING_SAVED: BeforeTurnResult = { saved: 0, refused: [] };
/** The step every turn awaits after its echo and before it is posted (`sendTurn`, the one place a
 *  turn is posted). The editor registers its save of the session's unsaved buffers
 *  (`web/editor/EditorCentre.tsx`), so this module imports nothing from the editor. */
type BeforeTurn = (sessionId: string, paneId: number | null) => Promise<BeforeTurnResult>;
let beforeTurn: BeforeTurn | null = null;
export function setBeforeTurn(fn: BeforeTurn | null): void {
  beforeTurn = fn;
}

export class Input implements InputConfirmations {
  /** An echo's seq → the seq of its save warning, so the warning moves with the echo when the
   *  record's UserMessage replaces it. */
  readonly saveWarnings = new Map<number, number>();
  /** The seqs of the echoes still waiting for their message on the record, in send
   *  order. A refused turn takes its echo out, so a later message with the same words never takes
   *  it. */
  readonly waitingEchoes: { seq: number; text: string }[] = [];
  /** The turn submitted and not yet acknowledged. TURN_ACK is written when the turn's UserMessage
   *  reaches the stream (the kernel has the turn), or when the POST returns if that comes first,
   *  once. The POST returns only at the turn's end (the server's `turn_sync`), so TURN_ACK cannot
   *  wait for it: T6 allows 10 s. */
  ackPending: { sessionId: string; turnIndex: number } | null = null;

  constructor(
    private readonly store: ViewStore,
    private readonly client: SubstrateClient,
    private readonly port: TranscriptPort,
    private readonly session: SendPreconditions,
  ) {}

  /** Forget the echoes and their warnings, and the turn awaiting its ack unless it belongs to
   * `nextSessionId`:
   *  a pane that attaches its own session again still has that turn's ack to write. */
  reset(nextSessionId: string | null): Pick<PaneView, "nextTurnIndex" | "turnFailure"> {
    this.waitingEchoes.length = 0;
    this.saveWarnings.clear();
    if (this.ackPending && this.ackPending.sessionId !== nextSessionId) this.ackPending = null;
    return this.empty();
  }

  empty(): Pick<PaneView, "nextTurnIndex" | "turnFailure"> {
    return { nextTurnIndex: 0, turnFailure: null };
  }

  recorded(
    sessionId: string,
    envelope: RecordEnvelope,
  ): { replaces: number | null; warning: number | null } {
    const pending = this.ackPending;
    if (
      pending &&
      pending.sessionId === sessionId &&
      envelope.payload?.turn_index === pending.turnIndex
    ) {
      this.ackPending = null;
      this.store.emit(Signal.TURN_ACK, { session_id: sessionId });
    }
    const said = envelope.payload?.text;
    const text = typeof said === "string" ? said : "";
    const waiting = this.waitingEchoes.findIndex((echo) => echo.text === text);
    if (waiting < 0) return { replaces: null, warning: null };
    const [echo] = this.waitingEchoes.splice(waiting, 1);
    const warning = this.saveWarnings.get(echo.seq) ?? null;
    this.saveWarnings.delete(echo.seq);
    return { replaces: echo.seq, warning };
  }

  async sendTurn(text: string, opts: SendTurnOptions = {}): Promise<void> {
    const trimmed = text.trim();
    if (!trimmed) return;
    const viewOnly = this.store.snapshot().viewOnly;
    if (viewOnly) {
      this.port.appendNote(viewOnly, true);
      this.store.emit(Signal.TURN_REFUSED_VIEW_ONLY, {});
      return;
    }
    await this.session.ensureOpen();
    const sessionId = this.store.snapshot().sessionId;
    if (!sessionId) return;
    this.session.resumeIfEnded();
    // Local echo first so the shell never looks hung during a slow round-trip.
    const echoSeq = this.port.localSeq();
    this.port.append({
      seq: echoSeq,
      kind: EnvelopeKind.UserMessage,
      role: "user",
      text: trimmed,
      ...(opts.attachments?.length ? { attachments: opts.attachments } : {}),
    });
    this.waitingEchoes.push({ seq: echoSeq, text: trimmed });
    const turnIndex = this.store.snapshot().turnIndex;
    this.store.patch({ nextTurnIndex: turnIndex + 1, turnFailure: null });
    this.session.turnSent();
    const attachments = opts.attachments ?? [];
    // The session's unsaved buffers are saved before the turn is posted, so the model
    // reads what the person sees. A save refused as stale leaves its file unwritten, is named under
    // the message, and the message still goes.
    const before = beforeTurn
      ? await beforeTurn(sessionId, this.store.paneId).catch((e: unknown): BeforeTurnResult => ({
          saved: 0,
          refused: [{ path: "", why: `the save before sending failed: ${String(e)}` }],
        }))
      : NOTHING_SAVED;
    if (before.refused.length) {
      const warningSeq = this.port.localSeq();
      this.saveWarnings.set(echoSeq, warningSeq);
      this.port.append({
        seq: warningSeq,
        kind: "SaveRefused",
        role: "warning",
        text: `not saved before sending: ${before.refused.map((r) => r.why).join("; ")}`,
      });
    }
    this.store.emit(Signal.TURN_SUBMITTED, {
      session_id: sessionId,
      turn_index: turnIndex,
      text_length: trimmed.length,
      attachments: attachments.length,
      saved: before.saved,
    });
    this.ackPending = { sessionId, turnIndex };
    const result = await this.client.fetchJson<unknown>(
      `/api/session/${encodeURIComponent(sessionId)}/turn`,
      {
        method: "POST",
        body: opts.skill
          ? { text: trimmed, skill: opts.skill }
          : opts.driverCommand
            ? { text: trimmed, driver_command: true }
            : attachments.length
              ? { text: trimmed, attachments }
              : { text: trimmed },
      },
    );
    if (!result.ok) {
      // The refused echo waits for nothing; it stays where it is, with its warning under it. The
      // kernel took no turn, so the turn count goes back (the next TURN_SUBMITTED.turn_index is the
      // record's next).
      const waiting = this.waitingEchoes.findIndex((echo) => echo.seq === echoSeq);
      if (waiting >= 0) this.waitingEchoes.splice(waiting, 1);
      if (this.store.snapshot().nextTurnIndex === turnIndex + 1)
        this.store.patch({ nextTurnIndex: turnIndex });
      this.port.append({
        seq: this.port.localSeq(),
        kind: "TurnError",
        role: "warning",
        text: `turn refused: ${result.detail}`,
      });
      this.store.patch({ turnFailure: { detail: String(result.detail), atT: Date.now() / 1000 } });
      if (this.ackPending?.turnIndex === turnIndex) this.ackPending = null;
      this.store.emit(Signal.TURN_REFUSED, {
        failure_class: result.failureClass,
        detail: result.detail,
      });
      opts.onRefused?.();
    } else if (this.ackPending?.turnIndex === turnIndex) {
      this.ackPending = null;
      this.store.emit(Signal.TURN_ACK, { session_id: sessionId });
    }
  }

  /** Interrupt the in-flight turn. Server refuses if no turn is
   * running (returns {interrupted: false}). Records the outcome as a
   * transcript row so the UI shows what happened. */
  async interruptTurn(
    tier: TurnInterruptedTier = TurnInterruptedTier.HARD,
    recordRoot?: string,
  ): Promise<void> {
    const sessionId = this.store.snapshot().sessionId;
    if (!sessionId) return;
    // Descent scope: when `recordRoot` is set, the client
    // is descended into a delegate; the server routes the interrupt to
    // the CHILD runtime's producers, not the session's.
    const params = new URLSearchParams({ tier });
    if (recordRoot) params.set("record_root", recordRoot);
    const result = await this.client.fetchJson<{
      interrupted?: boolean;
      landed?: boolean;
      signal?: boolean;
      pending?: boolean;
      tier?: string;
      scope?: "session" | "descent";
      record_root?: string;
    }>(`/api/session/${encodeURIComponent(sessionId)}/interrupt?${params.toString()}`, {
      method: "POST",
      body: {},
    });
    if (!result.ok) {
      this.port.append({
        seq: this.port.localSeq(),
        kind: "InterruptFailed",
        role: "warning",
        text: `interrupt failed: ${result.detail}`,
      });
      return;
    }
    const wasInterrupted = result.data?.interrupted === true;
    const landed = result.data?.landed === true;
    const isSignal = result.data?.signal === true;
    // The turn was still loading its record; the cancel runs as it finishes.
    const isPending = result.data?.pending === true;
    const scope = result.data?.scope === "descent" ? "descent" : "session";
    const scopeSuffix = scope === "descent" ? " · scoped to child" : "";
    let text: string;
    if (isSignal) {
      text = `^C — soft interrupt requested; the model will stop after this tool${scopeSuffix}`;
    } else if (isPending && !landed) {
      text = "^C — interrupt taken; the turn stops when it finishes loading";
    } else if (wasInterrupted && tier === TurnInterruptedTier.HARD) {
      text =
        scope === "descent"
          ? "^C — hard interrupt; tool cancelled · cancel_producer on the child's runtime"
          : "^C — hard interrupt; producer cancelled";
    } else if (wasInterrupted) {
      text = `^C interrupt (${landed ? "landed" : "dispatched — envelope arriving on /events"})${scopeSuffix}`;
    } else {
      text =
        scope === "descent"
          ? "^C — no turn in flight on the child (already parked or ended)"
          : "^C — no turn in flight";
    }
    this.port.append({
      seq: this.port.localSeq(),
      kind: "Interrupted",
      role: "system",
      text,
    });
    this.store.emit(Signal.TURN_INTERRUPTED, {
      was_interrupted: wasInterrupted,
      landed,
      tier,
      signal: isSignal,
      scope,
    });
  }
}
