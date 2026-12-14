---
id: 255
card: window-editor D9 preflight
status: closed
phase: 6
pass_kind: observation
---

# Sprint 255 — shared-session close ownership preflight

## scope

Read-only source investigation for D9. Today App.closePaneNow ends whatever session
its pane holds before dropping the pane. Intended behavior: closing a pane whose
session another pane or window shows drops that holder and leaves the session/turn
running; closing the last holder ends it as today. Determine actual owners, race
boundaries and a deterministic red gate design before implementation is dispatched.
Do not implement code or run the app in this card.

## prerequisites

UI05e46a55, substrate1479ab11. This investigation is independent of pending integrations.
D3a and D6 are reviewed changes in other branches; do not read or alter their branches.
D8 implementation is being prepared and will touch Main lifecycle, native channels,
preload and renderer boot. Identify overlap; future implementation must serialize it.

## context_files

Read original sdd-kit-3/AGENTS.md, this card and relevant source only. User overrides
the kit's larger startup ritual: no blackboard, working agreement, plans or other cards.
- web/app/App.tsx, web/controller/binding/pane_registry.ts, web/controller/attach.ts
- web/controller/run_record/session_lifecycle.ts and actual child/delegate pane callers
- electron/main/channels/native_channels.ts, sender.ts, windows/window_table.ts,
  windows/create_window.ts, ports/link_table.ts, electron/preload.ts, web/window/boot.ts
- existing harness/library helpers for deterministic sessions, panes and multiple windows
- existing close/cancel, pane linking and child/delegate gates; gate_index.ts
- relevant current vocabulary entries and installed Electron IPC types when needed
Follow actual paths/callers where this list is stale. Read owners in full.

## signal contract

No new runtime emissions. Report current close/end/drop sequences using actual existing
tag names and record kinds. Explicitly distinguish source findings from observed runtime.
Identify whether existing tags can grade shared-session closure without adding vocabulary.

## artifact contract

Only this card's Signal Report may change. No product, test, baseline, plan or registry edits.
The report must name exact files/functions/state owners for local and remote holders,
state what closing a delegate child currently does and recommend its rule with evidence.
It must cover concurrent closes, a window disappearing or not answering, stale identities,
a pane rebinding while a response is pending, and the single remaining pane's close behavior.
Determine whether a holder table already exists, when it is updated, and who should own a
new table only if needed. Avoid solving cross-window races with an unbounded query/poll.
Give a bounded minimal implementation scope and deterministic gate scenarios that prove
both same-window and cross-window first-close survival and last-close ending. Keep end
session as an explicit action distinct from closing a shared holder. No generic framework.

## command exit codes

Source search/read commands only; record errors/path corrections honestly. No build,
full suite, runtime fixture or packaging. No commit/push required for this read-only
preflight: supervisor will commit the completed report with its future card.

## observation contract

No runtime observation is claimed here. Specify the future deterministic scratch-store
gate's driving steps, exact observable session/turn state, expected traces and owned
process cleanup. Name any uncertainty requiring a focused probe in the next card.

## done criteria

A source-grounded scope/report gives the supervisor enough information to author the red
regression and implementation cards, including dependencies and child-close semantics.

## notes

The current plan's three-path sketch is incomplete for cross-window ownership. Main
answers for other windows; it must not import renderer stores. Prefer existing bridge
and connection ownership where it already expresses holders. SDD resolve-and-record
applies to recommendations; supervisor ratifies final architecture/scope decisions.

## self-review checklist

- [x] One bounded read-only ownership investigation.
- [x] Source findings cannot be reported as runtime passes.
- [x] Cross-window races and delegate semantics explicitly requested.
- [x] No implementation or unrelated planning reads.

## where to work

Only the paired card/shared-session-preflight worktree. Edit this report only, leave
pending and send the concise findings/path list to the supervisor, then stop. Fresh
one-shot builder; supervisor owns decisions, integration and closure.

## signal report

### Outcome

Source review at UI 05e46a55 and kernel 1479ab11 on card/shared-session-preflight. No runtime observations. The renderer knows what its panes display. Main knows which documents own the panes and can serialize a close against every other window. Main's current port table contains no session IDs.

### Present owners and close sequence

- web/app/App.tsx:612, closePaneNow, returns immediately if the layout has one pane. Otherwise it reads the target controller's snapshot().sessionId, starts Attach.endSession("user_close") for any session ID, drops the controller and updates the grid through web/surface/tiling.ts:80. The menu enters this path at App.tsx:1242. In editor view the same command closes the active file or group first (App.tsx:1209). File → Close Window uses BrowserWindow.close() separately (electron/main/menu.ts:84). Keep the single-layout-pane guard. A sole holder of a session is closable in a layout that also contains a blank pane.
- web/window/boot.ts:52 constructs one PaneRegistry per renderer and spawns pane 1. web/controller/binding/pane_registry.ts:39 owns byPane, a separate RunController per pane ID even when two panes show one session. RunController.snapshot() is the live local truth. In web/controller/attach.ts, openSession sets the ID on a creation ack, attachExisting sets it on a successful manifest read, attachRecordRoot clears it, and forceClose clears it after explicit end. Picker, records page, URL restore/deep link and delegate all reach these paths. During an attachExisting rebind the old ID remains until success, with the old stream restored on failure. An ended envelope can mark endedReason while retaining the ID, and a later turn can resume the session. Use the actual session ID, including if the follower is reconnecting. Record-root views and unbound pickers have a null ID.
- PaneRegistry.spawn/drop use native:pane-link from electron/preload.ts:90. electron/main/channels/native_channels.ts:22 validates the ID and operation, and sender.ts / sender_check.ts:31 derive the registered window from the sender and check the current top frame and app origin. windows/window_table.ts tracks registered and loaded BrowserWindows. ports/link_table.ts:10 tracks pane IDs by window with {host, posted}; ports/link_posting.ts:34 posts the two ends. create_window.ts:78 retires links on window close or top-frame navigation. host_supervisor.ts:52 can remove and recreate links during host restart while the renderer still displays the same session. The daemon catalog and SSE stream likewise have no GUI holder ownership. PANE_BOUND can occur before the session attaches, and App.notePanes emits it on the transition to showing a binding, so it cannot track later rebinds. The application has no shared session-holder table.
- Attach.endSession emits SESSION_END_REQUESTED(session_id, reason=user_close) before POST /api/session/<id>/end. PaneRegistry.drop disconnects the controller and follower, deletes it, closes the link and releases the client. App.notePanes emits PANE_CLOSED(pane_id, had_session) after the layout commits. Main can emit PORT_CLOSED(host=window_host, reason=pane_closed, pane_id) for a posted link. Local follower disconnect unsubscribes silently. STREAM_CLOSED is possible from a live stream callback or end path and is not required for a dropped pane. The window, Main and server trace files have distinct sequences.
- daemon/sessions/routes_end.py:23 owns the endpoint. orchestration/session_ending.py:63 walks descendants deepest first, hard-interrupts running turns and dispatches SessionEndRequested. A normal initialized session writes the SessionEnded record with reason user_end for source user_close (orchestration/session/triggers.py:307), and the route emits SESSION_ENDED(session_id, outcome=ended, seq). A fresh never-opened session produces outcome=fresh and no SessionEnded envelope. web/controller/record_view/turn_rows.ts:192 emits SESSION_ENDED_LOCAL only if a follower folds the envelope. web/controller/run_record/session_lifecycle.ts owns Studio validate/build. Explicit end through web/window/Dialogs.tsx:621 or web/controller/input/slash_commands.ts:123 remains a separate action without a holder count.

### Delegate panes

RunListing.readChildren polls the child-session catalog and emits DELEGATE_CHILD_STARTED (web/controller/run_record/run_listing.ts:150). App.openSessionPane tags the pane with childSid and opens it via that pane's ordinary Attach.attachExisting(childId) (App.tsx:1032,1256). It is interactive. Run-record panes instead use attachRun/attachRecordRoot. orchestration/delegation/child_session.py:78 creates a separate catalog session with a parent link and dispatches the first UserMessage as a delegate. Today closing an attached child pane ends that child and its descendants, including an in-flight delegated turn. The parent is outside the downward traversal, although its waiting delegate call can lose the answer and surface a tool failure (orchestration/delegation/delegate_tool.py:153).

Apply the same holder rule to the child ID. One of several views can close while the child and its caller's pending delegate continue. Closing the last child holder retains the current child end, including its effect on the waiting call. Count a caller pane only if it actually binds the same child ID. A pending/failed child's UI label conveys no claim. A parent last-close still invokes the existing descendant cascade, even if a descendant is visible elsewhere. Independent descendant survival would change the session-end contract.

### Recommended decision and races

1. Main owns a small table of accepted bindings. Scope identity to the validated window and current document generation, plus a pane instance and monotonic binding revision. Update on accepted session open/attach, successful rebind, clear to a raw record or empty controller, and drop. Failed or superseded attach leaves its old claim intact. Register before publishing the binding to the renderer. Do not couple claim lifetime to live ports or count from signals. Inject a narrow bridge from boot through PaneRegistry into Attach. For non-Electron the decision can use that renderer's local registry.
2. Main compares the exact binding, releases it and checks remaining claims in one synchronous operation. Zero reserves a single end for the captured session ID before awaiting I/O. Duplicated or stale commands do nothing. Two concurrent closes of current holders produce one release and one end reservation. A bind accepted before the close counts. If close reserves first, reject a new bind to that ID while ending with a finite result. Once end settles, a later attach reads a fresh manifest and can show the ended record under existing rules. Guard against a manifest read begun before the close installing stale running state after end. One small option is to re-read after Main admits a binding into an empty holder count, before publishing it, and release the claim on failed revalidation.
3. Capture the exact controller and binding when a pane close starts. Coalesce repeated closes and recheck the identity after the bounded reply before dropping the controller or changing the grid. If rebind won, keep the new binding and ignore the stale close response. If close won, invalidate the old controller's later attach/open commits. Attach's current request counter covers superseded manifest responses, while openSession and both flows need disposal checks around awaits. Reserve local removals before applying the one-layout-pane floor so simultaneous closes in one renderer cannot remove the last tile through a stale React read. If there is no authoritative close response, keep the pane pending reconciliation of that operation; a timeout is never a last-holder grant.
4. Retire a document's claims on top-frame replacement, renderer death and window close using the create_window.ts lifecycle, before the crash-recovery dialog can wait. Make teardown idempotent and reject old-document IPC after reload. Same-document URL changes and WindowHost restarts preserve claims. A still-present but unresponsive window retains its already accepted claims and is never queried. When teardown comes first an explicit close sees only the remaining claims. When teardown comes second it only releases claims, even if it leaves the session with no views. Crash, navigation and File → Close Window do not initiate a new end.
5. Existing pane transport protects a mutating request already posted to the WindowHost during ordinary pane release. web/transport/pane_port_client.ts:207,350 marks POST /end as surviving (web/transport/route_family.ts:171), and electron/window_host/main.ts:978 skips those requests in ordinary close cancellation. An unsent pane-port queue is discarded, and electron/main/hosts/window_hosts.ts:66 stops the WindowHost during whole-window teardown. An atomic grant sent back to the closing renderer alone therefore leaves an accepted end dependent on that renderer/host. For full post-acceptance durability, dispatch the existing fixed /end request under an app lifetime after Main reserves it. The smallest candidate is a narrow bounded Unix-socket operation in electron/main/daemon_process.ts using the effective store/socket. Main's current TCP health request is startup-only, and .dependency-cruiser.cjs:138 prohibits Main importing window_host/requests.ts or other host internals. If the transport must stay in a utility process, add one typed end operation on the app-lifetime ServiceHost using the existing DaemonRequests helper, with a reply/failure boundary. The current ServiceHost has no daemon-end handler. Reuse one typed request and do not blindly retry after an ambiguous result. The existing session transport has a 30-second deadline while a descendant cascade can run longer. A single running-status read cannot clear an ambiguous write, because an already accepted end can still land. Keep the close reply bounded and leave the affected ID unavailable for a new live binding until an authoritative outcome is known. Decide the recovery for that exceptional state before dispatching implementation. A timed-out renderer must neither start an independent POST nor poll peer windows.

### Future write scope

- Binding and close path. A small new electron/main/windows/pane_sessions.ts, existing electron/main/windows/create_window.ts, electron/main/channels/native_channels.ts and electron/preload.ts, plus web/window/boot.ts, web/controller/binding/pane_registry.ts, web/controller/run_controller.ts to pass the hook, web/controller/attach.ts and web/app/App.tsx. Reuse senderWindow and leave port ownership in ports/link_table.ts. D8 touches Main lifecycle, native channels, preload and boot. Integrate or rebase over D8 before changing those shared seams.
- Dispatch option. Add electron/main/daemon_process.ts for the narrow Main adapter, or electron/main/hosts/service_host.ts and electron/service_host/main.ts for a typed utility-host operation. The ServiceHost already receives the effective store environment. Neither option needs a change to the daemon end route, delegate implementation, layout helper or paired kernel.
- Regression. Add harness/shakeout/shared_session_close.ts and its entry in harness/gate_index.ts. harness/gates/hosts/close_and_cancel_pane.ts:128 currently checks the daemon's POST via socket relay, and line 159 also expects that POST in the pane's renderer RequestTracker. A detached dispatch needs the latter assertion retargeted to its authoritative dispatch/response while preserving the relay assertion and the stream/held-read cancellation checks. Regrade both close_and_cancel modes and delegate_pane after integrating.

### Future gate and observations

1. Launch with launchArgs into a scratch SUBSTRATE_HOME and offline roster. Start watchDaemon before launch. Reuse daemonOf/daemonAt, pane_driving splitPane/startAttach/paneState, main_process_driving openNewWindow and the native menu close path from close_and_cancel_pane.ts:77. Read actual BrowserWindow IDs from Playwright handles. For the same-window case put two holders of S and a blank pane in one window. For the cross-window case use a holder of S in each window, each layout with a blank pane. Use pane ID 1 in both windows to catch identity collisions. Use a fresh S per case and grade the cases independently. Wait for snapshot S and a connected follower in both holders. After implementation the attachment acknowledgment must also imply the Main claim exists.
2. Use the deterministic scripted bash fixture pattern in streaming_sessions.ts:29 with owned scratch-file barriers. Emit a ready line, wait for release file one, emit a unique continued line, then wait for release file two within a bounded tool lifetime. Start the turn from the gate daemon client and retain its promise. Establish the premise from manifest status=running, the indexed UserMessage and ready ToolProgress for the same call, and both views receiving the turn. Use bounded waits with fixture failure distinct from behavior failure.
3. Close the first holder. Require its DOM and registry removal, PANE_CLOSED for the specific window/pane, release of its stream, and zero POSTs to S's /end. Release file one and require new ToolProgress from the same call in the surviving pane. Require status=running and no SessionEndRequested or SessionEnded. The positive post-close progress avoids relying on a momentary absence of an end trace. The base is predicted to fail here in each layout by submitting /end.
4. Close the last holder with file two still absent, leaving the blank pane. Require one completed POST /end and one server SESSION_ENDED for S with outcome=ended, manifest status=ended, and one record SessionEndRequested(source=user_close) followed by SessionEnded(reason=user_end) and substrate.RunFinalised. Verify the tool no longer owns a running process and never passed the second barrier. Use readEnvelopes, writtenRecords/windowRecords, daemon status and the socket relay. Grade SESSION_END_REQUESTED at accepted dispatch with window attribution where possible. A dropped controller need never emit SESSION_ENDED_LOCAL or STREAM_CLOSED. The existing tags and record kinds suffice.
5. Add deterministic checks for simultaneous close decisions, duplicate/stale identity, rebind, replacing documents, a dead renderer, a stalled renderer with an accepted binding, and a bind across the end reservation. Drive ordering at the Main decision boundary rather than by racing delays. Confirm Close Pane on a sole layout leaves it visible and sends no end. Exercise a delegate child with two views and confirm the parent session survives the child's last close. Check that explicit End Session still ends a session with two holders.
6. In finally, release the owned fixture barriers as needed, settle the tracked turn, close the app and socket relay with bounded waits and verify exit of the backend and its descendants scoped to this scratch store (harness/library/process_lookup.ts). Clean up launchArgs and the fixture workspace with diagnostics retained on failure. First probes for the next card should verify the bash progress markers and interrupted-turn record sequence, document IPC ordering on navigation/crash recovery, and one complete /end at the relay if the closing renderer disappears after Main accepts the explicit close.

### Command evidence

Source reads and searches only. Git status/rev-parse confirmed both heads and the pre-existing untracked card. Early searches used absent electron/hosts, server and vocabulary paths, and two shell globs had no match. Corrected reads used electron/main/hosts, daemon/sessions, checked-in vocabulary 0.87, and the paired kernel's src/substrate/agents/tools/shell_tool.py. The Electron declaration file was absent in this worktree, so event ordering remains a focused probe. No app, tests, build or runtime fixture ran.

## Supervisor preflight close

Read the complete report and checked its App close and Main import-boundary claims.
The source-investigation contract passes; no runtime success is asserted. This report
is input to a future implementation card, not ratification of every proposed mechanism.
Preserve explicit-close semantics, sole-layout guard and existing descendant cascade;
window teardown/crash only retire claims. Choose the smallest compliant durable-end
path and bounded ambiguous-outcome recovery before implementation. D8 shared paths
must land first. Correct the future gate name to the plan's close_shared_session.ts.

Rubber Duck Pass: current end/drop signals are narrated from source, not a capture.
No new vocabulary is needed by this report. Missing-pair and timing claims need the
future positive-progress/last-end gate; stale identity/order hazards are recorded in
its scope. No observed payload or tone anomaly is claimed. These are explicit next-card
obligations, so they do not block completion of this read-only investigation.
