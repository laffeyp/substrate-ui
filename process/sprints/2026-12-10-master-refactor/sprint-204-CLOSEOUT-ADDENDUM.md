# Sprint 204 — closeout addendum

Added 2026-12-13 by sprint 228. Sprint 204 closed without the Rubber Duck Pass over a packaged trace. This is that pass. The app is the package built from substrate-ui `16febcbf` with substrate `b6d07460` (`APP_BOOTED`: `packaged=true`, `vocab_version=0.87`), on a temporary state folder with the deterministic driver. One session had a bundle (`standard-low`), a role (`planner`), a skill (`dellm`), a turn with a file and a folder attachment, and a review run; a second session held a language view over the size that starts a child; one application run followed. Routes of the sprint were read in that order.

## Step 1: sequence narration

```
t=0.491  SESSION_CREATED (session_id s_45d1…, driver deterministic, workspace_shape flat, continued_from none)
→ The server created a session.
t=0.593  TURN_ACCEPTED (turn_index 1, attachments 2, by_reference 0)
→ A turn with two attachments was accepted: the file a.py and the folder docs with its listing sent whole.
t=1.039  API_REFUSED (area records, status 404, cause record_get:99)
→ The server refused a /api/ request about a record with 404, in record_get.
t=4.234  SESSION_CREATED (second session) … t=4.235 to t=5.194 four TURN_ACCEPTED, attachments 0
→ Four turns of 5,000 repeated sentences each, the size that makes the language view start a child.
t=7.380  APPLICATION_RUN_STARTED (best_of_n_verified, awaited true)
t=7.383  APPLICATION_RUN_FINISHED (status finalised)
→ One awaited application run started and finished.
t=7.476  SERVER_STOPPED (ended 2, skipped 0, failed 0)
→ The quit ended both sessions.
```

The records list (`GET /api/records`, 1 entry: the run), the six views of that record (`events`, `run_graph`, `summary`, `narrate`, `io`, `topology_graph`, each 200) and the list of sessions by status (`live` 0, `parked` 2, `ended` 0, `interrupted` 0) are answered without a server tag: the vocabulary has none for a read.

## Step 2: observations

1. Missing pair, none: `APPLICATION_RUN_STARTED` has its `APPLICATION_RUN_FINISHED`; every `SESSION_CREATED` has its `TURN_ACCEPTED`.
2. Vocabulary gap, none new: a read of the records list, a view or the sessions list writes no tag, as the vocabulary says; a refusal is the one thing that writes one.
3. Payload: `TURN_ACCEPTED` at turn 1 carries `attachments=2`, `by_reference=0`, as sent. No `FILES_LISTED_ALL` precedes it, because the folder's listing came in the request.
4. Order: the window's pane 2, opened for the review run (`PANE_OPENED cause=run`, `CHILD_RECORD_ATTACH_REQUESTED`), wrote `API_REFUSED records 404 record_get:99` at t=1.039, 11 ms after the pane opened, and still attached (`RECORD_OPENED outcome=attached`). Cause, by reading: once the pane attaches, `web/controller/attach.ts:257` calls `loadTopologyGraph(manifest.session_id)`, which asks `/api/records/<id>/topology_graph`; for a review run the id is `r_e7c21cc55326-defects`. `RecordCatalog.record_path` (`orchestration/records/catalog.py`) looks in the runs folder, and for a name that matches `_SESSION_ID_RE = ^s_[0-9a-f]{8,32}$` in the sessions folder; `r_e7c21cc55326-defects` does not match it (it starts `r_`), so the route answers 404 `no record`. `loadTopologyGraph` in `kernel_projections.ts` returns on a refusal, so what a person loses is the topology graph of a review's pane, which is never drawn. The same call stands at `94c048ea` (`attach.ts:255`) and on `main` (`web/vm/session_controller.ts:1101`): stage 5 did not bring it.
5. Timing: nothing surprising. The language view over the big session started one child process (`orchestration.language.child_process`, parent the daemon) and returned 200 with `lines`, `lanes`, `shifts`, `changes`, `warmup`, `last_seq`.
6. Tone: no player-facing string in a payload.

## Step 3: disposition

- Observation 4: `recorded`, owned by controller card 18 (stage 8), which asks for the topology graph by record root. Its row in the controller plan now carries the check: a review run's pane loads its topology graph, and no `API_REFUSED` is written.
- Observations 1, 2, 3, 5, 6: nothing to resolve.
