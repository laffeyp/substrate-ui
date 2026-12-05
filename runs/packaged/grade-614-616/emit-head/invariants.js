"use strict";
// SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
// Copyright (C) 2026 Peter Laffey
// The runtime checker (plan process/planning/2026-11-05-sdd-signals, item 5; vocabulary v0.22,
// sprints 373, 375 and 376). Main hands it every record it writes, its own and each window's, in the order it
// writes them. A record that breaks one of the vocabulary's rules comes back as an INVARIANT_BROKEN
// payload: the rule's id, the state the rule read, and the last RECENT records, this one last
// (foundation 01: an assertion failure carries the recent history and the state involved).
//
// Rules checked here, by their ids in the vocabulary:
//   S1  main's first record is APP_BOOTED; each window's first is WINDOW_BOOTED.
//   S2  main's last record is APP_QUIT_COMPLETED: checked by the next boot in electron/main.ts
//       (checkLastBoot), since a boot that ends without it cannot report it (v0.24).
//   S3  a pane's PICKER_LINE_ENTERED comes after a PICKER_FOLDER_ARMED, since the pane last opened
//       or disarmed its folder.
//   S4  PICKER_COMMITTED comes after the pane's tone line, and the pane's next PANE_BOUND says how
//       picker. A commit binds the pane in the same handler (App.tsx commitPane), before any session
//       opens, so a pane that closes or commits again before that bind breaks S4 too.
//   S5  a pane holds one session at a time (v0.21): its last ack or attach names it, replacing any
//       before it (the records page attaches another session into a pane that holds one); every
//       later transcript row record of the pane that names a session names that one.
//   S6  SESSION_OPEN_ACKED comes after the pane's SESSION_OPEN_REQUESTED.
//   S11 a pane's EDITOR_OPENED opens its editor run, and every other editor record of the pane comes
//       inside an open run (sprint 408): a second open, a close with none open, or an editor tag
//       outside a run breaks it. EDITOR_KEY_REFUSED is exempt (a refusal at a picker has no run).
//       PANE_CLOSED ends the run; a window's WINDOW_BOOTED (a reload) ends every run of that window.
//   S10 a pane's EDITOR_FOLLOW_MARKED for a call's seq is resolved by exactly one EDITOR_FOLLOW_CONFIRMED or
//       EDITOR_FOLLOW_WITHDRAWN with that seq (v0.40, sprint 431): a second mark, or a resolution with no
//       mark open, breaks it; the marks open when the editor run ends are dropped with it (S11).
//   S8  a pane's TURN_SUBMITTED names the session its last ack or attach named (a turn that
//       resumes an ended session reopens the stream and writes no new attach).
//   E8  a TRANSCRIPT_SCROLLED that follows the bottom, unpinned, is at the bottom.
//   T1  SERVER_SPAWNED, then SERVER_BOUND within its window (main); a SERVER_EXITED first ends the
//       wait, as it ends T2's (v0.24).
//   T3  APP_QUIT_REQUESTED, then APP_QUIT_COMPLETED within its window (main).
//   T4  a progress watchdog (sprint 535; v0.76 reads the batched tags). A pane is behind when its
//       highest appended seq (STREAM_BATCH_FOLDED.last_seq, sprint 532) is above its highest
//       drawn/skipped seq (TRANSCRIPT_ROW_DRAWN.seq, or TRANSCRIPT_ROWS_SKIPPED.last_seq): the latest
//       row it was handed is not yet on screen. T4 breaks only when a pane is
//       behind and has drawn/skipped nothing for the window (a stuck renderer). Tracked per pane — the
//       two high-water seqs and the last draw/skip time — so the check is O(1) per record, never one
//       wait per envelope. Two designs this replaces, both from the batched window:
//       (a) sprint 524 folds a pane's envelopes per animation frame, so a long backlog (tens of
//       thousands of rows) drains over many seconds and a given row draws well after 1 s from its own
//       append — not a break, because the pane keeps drawing (the last-progress clock keeps moving);
//       (b) sprint 529 windows the transcript, so rows that scroll out of the DOM window are appended
//       but never drawn or skipped (a 37,606-row W1 replay leaves 229 such rows, seqs 5169-5454) —
//       not a break, because the highest appended seq is still drawn when the pane follows the bottom,
//       so the high-water seqs meet at rest. Per-seq attribution (which row was late) is traded for
//       O(1): T4 answers "is the renderer keeping up with what it was last handed", not "was this seq
//       late". A frozen renderer still breaks: its last batch's high seqs are appended and never drawn.
//   T5  a pane's SESSION_OPEN_REQUESTED, then its SESSION_OPEN_ACKED or _REFUSED within its window.
//   T6  a pane's TURN_SUBMITTED, then its TURN_ACK, TURN_REFUSED or TURN_REFUSED_VIEW_ONLY within it.
// A pane's session lasts until its PANE_CLOSED. PANE_OPENED clears only the picker (S3 reads "since
// its last PANE_OPENED"): on a reload, pane 1's attach (web/reveal.ts) is written before the App's
// mount writes pane 1's PANE_OPENED.
// A timing rule's window is the vocabulary's (TEMPORAL_WITHIN_MS, generated), measured on main's
// clock as the records reach the checker; wall time is never read. A rule breaks when its window
// passes with no answer, found by the next record or by tick(), which main calls on a timer and before
// its closing record. A pane's waits end with its PANE_CLOSED, a window's with that window's reload
// (WINDOW_BOOTED again) or its WINDOW_CLOSED: what is gone can draw nothing. From main's
// APP_QUIT_REQUESTED every wait but T3's ends and none opens: a quitting app's window stops drawing
// (the packaged key_signals gate, 2026-11-08: the server's SessionEnded at quit drew no row before the
// window closed), and its server is being stopped. A wait already late before the quit still breaks.
// A wait still open when the boot ends is not reported: its window had not passed.
// The rules that pair the Python server's records (server.jsonl, which main reads as it grows and
// hands here before each of its own and each window's records; sprint 376, vocabulary v0.22):
//   S1  the server's first record is SERVER_STARTED, or the SERVER_UNCAUGHT of a server that dies
//       before it binds (v0.24).
//   T2  main's SERVER_BOUND, then the server's SERVER_STARTED on that port within its window (the
//       server prints its port before it writes SERVER_STARTED; one already seen answers at once).
//   S7  each window SESSION_OPEN_ACKED has exactly one server SESSION_CREATED of that session before
//       it (the server writes it before it answers; sessions other clients open have no window ack).
//   S8  a session's window TURN_ACKs never outnumber its server TURN_ACCEPTEDs.
//   S9  each window SESSION_OPEN_REFUSED or TURN_REFUSED the server caused has an API_REFUSED of its
//       area before it: refusals of one area in the window never outnumber the server's.
Object.defineProperty(exports, "__esModule", { value: true });
exports.RECENT = void 0;
exports.createChecker = createChecker;
const signals_gen_1 = require("./signals.gen");
/** How many records an INVARIANT_BROKEN carries. */
exports.RECENT = 20;
/** The window's failure classes for a refusal the server did not make: no answer, or an answer it
 *  could not read (web/vm/client.ts fetchJson). Every other class is the server's refusal (S9). */
const NOT_THE_SERVERS = new Set(["network", "json_parse"]);
const REFUSAL_AREA = { [signals_gen_1.Signal.SESSION_OPEN_REFUSED]: "session", [signals_gen_1.Signal.TURN_REFUSED]: "turn" };
const bump = (m, k) => { const n = (m.get(k) ?? 0) + 1; m.set(k, n); return n; };
const isWindow = (r, w) => r.process === "window" && r.window_id === w.window_id;
const paneOf = (r) => r.pane_id ?? (typeof r.payload?.pane_id === "number" ? r.payload.pane_id : null);
function createChecker(now = () => performance.now()) {
    const recent = [];
    const started = new Set();
    const panes = new Map();
    let waits = [];
    let quitting = false;
    // Counts across the boot, by session_id or area: what the server wrote, what the windows wrote.
    const serverPorts = new Set();
    const created = new Map(), acked = new Map();
    const accepted = new Map(), turnAcks = new Map();
    const serverRefused = new Map(), windowRefused = new Map();
    // Zero a pane's T4 backlog: a pane or window that is gone draws nothing more (the per-envelope T4
    // wait used to end on PANE_CLOSED / WINDOW_BOOTED / WINDOW_CLOSED; the watchdog resets instead).
    const clearT4 = (st) => { st.t4MaxAppended = -1; st.t4MaxAnswered = -1; st.t4From = null; st.t4Broke = false; };
    function expire(out) {
        const t = now();
        const kept = [];
        for (const w of waits) {
            const within = signals_gen_1.TEMPORAL_WITHIN_MS[w.rule];
            if (t - w.at <= within) {
                kept.push(w);
                continue;
            }
            out.push({ rule: w.rule, window_id: w.window_id, context: { state: { from: w.from, pane_id: w.pane_id, within_ms: within, waited_ms: Math.round(t - w.at) }, recent: recent.slice() } });
        }
        waits = kept;
    }
    // T4 watchdog: break for any pane that holds rows pending and has drawn/skipped nothing for the
    // window. O(panes) per call (panes is bounded, not the backlog), called each record and on the
    // timer. From the quit on, no window draws, so none breaks (as the per-envelope waits ended at the
    // quit); a stall already past its window before the quit broke on the quit record, before `quitting`
    // is set.
    function checkT4(out) {
        if (quitting)
            return;
        const t = now();
        const within = signals_gen_1.TEMPORAL_WITHIN_MS["T4"];
        for (const [, st] of panes) {
            if (st.t4From && st.t4MaxAppended > st.t4MaxAnswered && !st.t4Broke && t - st.t4LastProgress > within) {
                out.push({ rule: "T4", window_id: st.t4From.window_id, context: { state: { from: st.t4From, pane_id: paneOf(st.t4From), within_ms: within, waited_ms: Math.round(t - st.t4LastProgress) }, recent: recent.slice() } });
                st.t4Broke = true;
            }
        }
    }
    function tick() {
        const out = [];
        expire(out);
        checkT4(out);
        return out;
    }
    function wait(rule, r, answers) {
        if (quitting && rule !== "T3")
            return;
        waits.push({ rule, from: r, at: now(), window_id: r.process === "window" ? r.window_id : null, pane_id: paneOf(r), answers });
    }
    function see(r) {
        recent.push(r);
        if (recent.length > exports.RECENT)
            recent.shift();
        const out = [];
        expire(out);
        checkT4(out);
        const p = r.payload ?? {};
        const broke = (rule, state) => out.push({ rule, window_id: r.window_id, context: { state, recent: recent.slice() } });
        // Answers, and the waits that end because their pane or window is gone.
        const gone = (w) => (r.name === signals_gen_1.Signal.PANE_CLOSED && isWindow(r, w) && w.pane_id !== null && paneOf(r) === w.pane_id)
            || (r.name === signals_gen_1.Signal.WINDOW_BOOTED && isWindow(r, w))
            || (r.name === signals_gen_1.Signal.WINDOW_CLOSED && r.process === "main" && w.window_id !== null && r.window_id === w.window_id)
            || (r.name === signals_gen_1.Signal.APP_QUIT_REQUESTED && r.process === "main" && w.rule !== "T3")
            // A server that exits binds and starts nothing; SERVER_EXITED is its incident (v0.24, P-0.24-T1-T2-END-AT-EXIT).
            || (r.name === signals_gen_1.Signal.SERVER_EXITED && r.process === "main" && (w.rule === "T1" || w.rule === "T2"));
        waits = waits.filter((w) => !w.answers(r) && !gone(w));
        // New waits.
        switch (r.process === "main" ? r.name : "") {
            case signals_gen_1.Signal.SERVER_SPAWNED:
                wait("T1", r, (x) => x.process === "main" && x.name === signals_gen_1.Signal.SERVER_BOUND);
                break;
            case signals_gen_1.Signal.APP_QUIT_REQUESTED:
                quitting = true;
                wait("T3", r, (x) => x.process === "main" && x.name === signals_gen_1.Signal.APP_QUIT_COMPLETED);
                break;
            case signals_gen_1.Signal.SERVER_BOUND:
                if (!serverPorts.has(p.port))
                    wait("T2", r, (x) => x.process === "server" && x.name === signals_gen_1.Signal.SERVER_STARTED && x.payload?.port === p.port);
                break;
        }
        if (r.process === "window" && paneOf(r) !== null) {
            const on = (x) => x.process === "window" && x.window_id === r.window_id && paneOf(x) === paneOf(r);
            switch (r.name) {
                // T4 is no longer a per-envelope wait; it is counted per pane below (checkT4).
                case signals_gen_1.Signal.SESSION_OPEN_REQUESTED:
                    wait("T5", r, (x) => on(x) && (x.name === signals_gen_1.Signal.SESSION_OPEN_ACKED || x.name === signals_gen_1.Signal.SESSION_OPEN_REFUSED));
                    break;
                case signals_gen_1.Signal.TURN_SUBMITTED:
                    wait("T6", r, (x) => on(x) && (x.name === signals_gen_1.Signal.TURN_ACK || x.name === signals_gen_1.Signal.TURN_REFUSED || x.name === signals_gen_1.Signal.TURN_REFUSED_VIEW_ONLY));
                    break;
            }
        }
        const stream = r.process === "window" ? `window-${r.window_id}` : r.process;
        if (!started.has(stream)) {
            started.add(stream);
            const first = r.process === "main" ? signals_gen_1.Signal.APP_BOOTED : r.process === "server" ? signals_gen_1.Signal.SERVER_STARTED : signals_gen_1.Signal.WINDOW_BOOTED;
            // A server that dies before it binds writes the SERVER_UNCAUGHT it dies of first (v0.24, P-0.24-S1-SERVER-CRASH).
            const crashed = r.process === "server" && r.name === signals_gen_1.Signal.SERVER_UNCAUGHT;
            if (r.name !== first && !crashed)
                broke("S1", { process: r.process, window_id: r.window_id, first: r.name, expected: first });
        }
        // The server's records, counted; each window record checked against them.
        const sid = String(p.session_id);
        if (r.process === "server") {
            if (r.name === signals_gen_1.Signal.SERVER_STARTED)
                serverPorts.add(p.port);
            if (r.name === signals_gen_1.Signal.SESSION_CREATED)
                bump(created, sid);
            if (r.name === signals_gen_1.Signal.TURN_ACCEPTED)
                bump(accepted, sid);
            if (r.name === signals_gen_1.Signal.API_REFUSED)
                bump(serverRefused, String(p.area));
            return out;
        }
        if (r.process === "window") {
            if (r.name === signals_gen_1.Signal.SESSION_OPEN_ACKED) {
                const n = bump(acked, sid);
                if (n > 1 || created.get(sid) !== 1)
                    broke("S7", { pane_id: paneOf(r), session_id: p.session_id, window_acks: n, server_created: created.get(sid) ?? 0 });
            }
            if (r.name === signals_gen_1.Signal.TURN_ACK) {
                const n = bump(turnAcks, sid);
                if (n > (accepted.get(sid) ?? 0))
                    broke("S8", { pane_id: paneOf(r), session_id: p.session_id, window_acks: n, server_accepted: accepted.get(sid) ?? 0 });
            }
            const area = REFUSAL_AREA[r.name];
            if (area && !NOT_THE_SERVERS.has(String(p.failure_class))) {
                const n = bump(windowRefused, area);
                if (n > (serverRefused.get(area) ?? 0))
                    broke("S9", { pane_id: paneOf(r), area, failure_class: p.failure_class, window_refusals: n, server_refusals: serverRefused.get(area) ?? 0 });
            }
        }
        // A reload ends the window's editor runs (S11), drops their follow marks (S10), and ends their
        // T4 backlog (the reloaded page draws afresh).
        if (r.process === "window" && r.name === signals_gen_1.Signal.WINDOW_BOOTED) {
            for (const [k, st] of panes)
                if (k.startsWith(`${r.window_id}:`)) {
                    st.editor = false;
                    st.marks.clear();
                    clearT4(st);
                }
        }
        // A closed window draws nothing more: end its panes' T4 backlog (its per-envelope waits used to end here).
        if (r.process === "main" && r.name === signals_gen_1.Signal.WINDOW_CLOSED) {
            for (const [k, st] of panes)
                if (k.startsWith(`${r.window_id}:`))
                    clearT4(st);
        }
        const paneId = paneOf(r);
        if (r.process !== "window" || paneId === null)
            return out;
        const key = `${r.window_id}:${paneId}`;
        if (r.name === signals_gen_1.Signal.PANE_CLOSED) {
            if (panes.get(key)?.awaitingBind)
                broke("S4", { pane_id: paneId, committed: true, bound: false, by: r.name });
            panes.delete(key);
            return out;
        }
        let st = panes.get(key);
        if (!st) {
            st = { armed: false, lastLine: null, awaitingBind: false, openRequested: false, session: null, editor: false, marks: new Set(), t4MaxAppended: -1, t4MaxAnswered: -1, t4LastProgress: 0, t4From: null, t4Broke: false };
            panes.set(key, st);
        }
        // T4 watchdog accounting (see the T4 note at the top). An append that raises the pane's high-water
        // appended seq above its drawn/skipped seq puts the pane behind: it starts the clock and is the
        // break's `from`. A draw or skip raises the drawn/skipped seq (so a later row catching up closes
        // the behind-spell, and windowed-out middle rows never leave it behind) and moves the clock
        // forward, clearing the one-break latch. checkT4 does the breaking.
        if (r.name === signals_gen_1.Signal.STREAM_BATCH_FOLDED) {
            // v0.76: a frame's fold raises the pane's appended high-water to the batch's last_seq.
            const seq = Number(p.last_seq);
            if (Number.isFinite(seq)) {
                const wasBehind = st.t4MaxAppended > st.t4MaxAnswered;
                if (seq > st.t4MaxAppended)
                    st.t4MaxAppended = seq;
                if (!wasBehind && st.t4MaxAppended > st.t4MaxAnswered) {
                    st.t4From = r;
                    st.t4LastProgress = now();
                    st.t4Broke = false;
                }
            }
        }
        else if (r.name === signals_gen_1.Signal.TRANSCRIPT_ROW_DRAWN) {
            // A drawn row raises the answered high-water to its own seq (per row, unchanged).
            const seq = Number(p.seq);
            if (Number.isFinite(seq) && seq > st.t4MaxAnswered)
                st.t4MaxAnswered = seq;
            st.t4LastProgress = now();
            st.t4Broke = false;
        }
        else if (r.name === signals_gen_1.Signal.TRANSCRIPT_ROWS_SKIPPED) {
            // v0.76: a frame's skip batch raises the answered high-water to the batch's last_seq, so an
            // appended seq that is skipped (a folded result, a hidden kind) still catches up to its append.
            const seq = Number(p.last_seq);
            if (Number.isFinite(seq) && seq > st.t4MaxAnswered)
                st.t4MaxAnswered = seq;
            st.t4LastProgress = now();
            st.t4Broke = false;
        }
        if (r.name === signals_gen_1.Signal.EDITOR_OPENED) {
            if (st.editor)
                broke("S11", { pane_id: paneId, editor_open: true, by: r.name });
            st.editor = true;
        }
        else if (r.name === signals_gen_1.Signal.EDITOR_CLOSED) {
            if (!st.editor)
                broke("S11", { pane_id: paneId, editor_open: false, by: r.name });
            st.editor = false;
            st.marks.clear();
            // v0.70 (P-0.70-S11-SEND): a save before send comes from any pane, its editor open or not.
        }
        else if (r.name.startsWith("EDITOR_") && r.name !== signals_gen_1.Signal.EDITOR_KEY_REFUSED && r.name !== signals_gen_1.Signal.EDITOR_SAVED_FOR_SEND && !st.editor) {
            broke("S11", { pane_id: paneId, editor_open: false, by: r.name });
        }
        // S10: a mark is resolved once, by the call's seq.
        if (r.name === signals_gen_1.Signal.EDITOR_FOLLOW_MARKED) {
            const seq = Number(p.seq);
            if (st.marks.has(seq))
                broke("S10", { pane_id: paneId, seq, marked: true, by: r.name });
            st.marks.add(seq);
        }
        else if (r.name === signals_gen_1.Signal.EDITOR_FOLLOW_CONFIRMED || r.name === signals_gen_1.Signal.EDITOR_FOLLOW_WITHDRAWN) {
            const seq = Number(p.seq);
            if (!st.marks.has(seq))
                broke("S10", { pane_id: paneId, seq, marked: false, by: r.name });
            st.marks.delete(seq);
        }
        switch (r.name) {
            case signals_gen_1.Signal.PANE_OPENED:
                st.armed = false;
                st.lastLine = null;
                break;
            case signals_gen_1.Signal.PICKER_FOLDER_ARMED:
                st.armed = true;
                st.lastLine = null;
                break;
            case signals_gen_1.Signal.PICKER_FOLDER_DISARMED:
                st.armed = false;
                st.lastLine = null;
                break;
            case signals_gen_1.Signal.PICKER_LINE_ENTERED:
                if (!st.armed)
                    broke("S3", { pane_id: paneId, armed: false, line: p.line });
                st.lastLine = p.line;
                break;
            case signals_gen_1.Signal.PICKER_COMMITTED:
                if (st.lastLine !== signals_gen_1.PickerLineEnteredLine.TONE)
                    broke("S4", { pane_id: paneId, last_line: st.lastLine });
                if (st.awaitingBind)
                    broke("S4", { pane_id: paneId, committed: true, bound: false, by: r.name });
                st.awaitingBind = true;
                break;
            case signals_gen_1.Signal.PANE_BOUND:
                if (st.awaitingBind && p.how !== signals_gen_1.PaneBoundHow.PICKER)
                    broke("S4", { pane_id: paneId, committed: true, how: p.how });
                st.awaitingBind = false;
                break;
            case signals_gen_1.Signal.SESSION_OPEN_REQUESTED:
                st.openRequested = true;
                break;
            case signals_gen_1.Signal.SESSION_OPEN_REFUSED:
                st.openRequested = false;
                break;
            case signals_gen_1.Signal.SESSION_OPEN_ACKED:
            case signals_gen_1.Signal.SESSION_ATTACH_STARTED:
                if (r.name === signals_gen_1.Signal.SESSION_OPEN_ACKED) {
                    if (!st.openRequested)
                        broke("S6", { pane_id: paneId, open_requested: false });
                    st.openRequested = false;
                }
                st.session = p.session_id;
                break;
            case signals_gen_1.Signal.TRANSCRIPT_ROW_DRAWN:
                // v0.76: S5 reads the per-row drawn tag only; TRANSCRIPT_ROWS_SKIPPED is a per-batch summary
                // with no per-row session_id, and every row it counts belongs to the pane's current session.
                if (st.session !== null && p.session_id != null && p.session_id !== st.session) {
                    broke("S5", { pane_id: paneId, pane_session: st.session, row_session: p.session_id, seq: p.seq });
                }
                break;
            case signals_gen_1.Signal.TURN_SUBMITTED:
                if (p.session_id !== st.session)
                    broke("S8", { pane_id: paneId, turn_session: p.session_id, pane_session: st.session });
                break;
            case signals_gen_1.Signal.TRANSCRIPT_SCROLLED:
                if (p.following === true && p.pinned === false && p.at_bottom !== true) {
                    broke("E8", { pane_id: paneId, following: p.following, pinned: p.pinned, at_bottom: p.at_bottom });
                }
                break;
        }
        return out;
    }
    return { see, tick };
}
