# Connection-architecture refactor: sprint plan (round 1)

2026-12-04, round 1. Built from `SEQUENCE-2026-12-04-connection-architecture-refactor-r3.md`, `RESEARCH-2026-12-04-connection-architecture-design-and-boundary-r2.md`, `RESEARCH-2026-12-04-refactor-breakdown-workflow-r2.md`, `../2026-11-30-connection-architecture/TARGET-2026-12-02-connection-architecture-language-stage.md`, runbook r11 and `sdd-kit-3`. Code read on `main` at `957b1b8`.

## The rule this plan applies

Only logic work gets a sprint card: a change to what the code computes, decides or proves (a fix, a fold, a new process, a test that pins behaviour, a measurement). Moving, renaming and splitting files, and deleting routes whose replacements have already passed their gates, are done in bulk as **mechanical batches**: one commit per batch, no card, no Rubber Duck Pass, with the batch's checks run and its exit codes recorded in a `built` entry on `BLACKBOARD.md`. This is the Architect's direction of 2026-12-04. Because a batch skips the card-and-contract flow, each batch is logged in `WORKING_AGREEMENT.md`'s hand-author log in the same commit (`AGENTS.md` hard rule 10).

A mechanical batch still follows two standing rules: baseline entries follow moved code in the same commit and no baseline total rises (runbook r11 8A.4), and the Electron checklist review is redone if `main.ts` or `preload.ts` changed.

The checks a batch runs: runbook r11 chapter 5 commands 1 to 7, `uvx pre-commit@4.7.0 run --all-files`, and `npm run gates:electron` when the batch touches `electron/` or `web/`.

## What the re-read of `957b1b8` changed

One commit landed after `3e49e4a` (`957b1b8`, the substrate-ui follow-on of the kernel's session move). It touched `substrate_boundary.py` only among source files; `server.py` is still 7,376 lines and every line number the paper cites holds. The kernel's session code moved: `_next_turn_index_from_record` is now `../substrate/src/substrate/session/registry.py:2047` (was `topologies/session/registry.py`). The nine files and their 24 `fetch` and 3 `EventSource` sites are as the paper lists them. The last card on `BLACKBOARD.md` is 640, so this plan's cards start at 641.

## Stage P. Preconditions

Ten logic cards and one batch. Cards 641 and 642 come first because stage 1's Golden Master waits on them.

| Card | Repo | Files | Concept | `pass_kind` | Points |
|---|---|---|---|---|---|
| 641 | substrate-ui | `server.py`, `tests/test_session_events_end.py` | `_session_events` ends on a `RunFinalised` at or before `since_seq`, so a caught-up reattach closes (`server.py:6069–6077`) | functional | 2 |
| 642 | substrate-ui | `server.py`, `tests/test_session_events_raw.py` | `_session_events` attaches raw and redeems every blob kind except `PromptComposed` (`:6036`) | functional | 3 |
| 643 | substrate-ui | `server.py`, `tests/test_workspace_snapshot.py` | `_workspace_snapshot` excludes generated directories and its `truncated` flag reaches the watch frame (`:3482–3510`); the watch sees `web/` in this repo | functional | 3 |
| 644 | substrate | `src/substrate/session/registry.py`, its test | `_next_turn_index_from_record` reads with `resolve_blobs=False` (`:2047`) | functional | 1 |
| 645 | substrate | session vocabulary, its rationale | `PAYLOAD_FIELD_PROPOSED`: `LanguageProfile.window` and the relation `window_lsm` keys; version bump (language-stage step 1) | docs | 2 |
| 646 | substrate | `language_producer.py`, its test | the producer writes `window` on user and model profiles and `window_lsm` in relation measures (step 2) | functional | 5 |
| 647 | substrate | `language_view.py`, an equality test | the view reads raw and folds `LanguageProfile`, `LanguageDrift`, `SessionChanged`, `UserMessage`; equal to today's view on both measured records (step 3) | functional | 5 |
| 648 | substrate-ui | `server.py`, `tests/test_session_language_single_flight.py` | `_session_language` single-flight: one computation, concurrent callers wait (`:5942–5987`) | functional | 2 |
| 649 | substrate-ui | `server.py`, `tests/test_api_record_projection.py` | `_api_record` answers a projection without reading the whole record with blobs resolved (`:6991–7033`) | functional | 5 |
| 650 | substrate-ui | `server.py`, `tests/test_studio_routes.py` | route `POST /api/validate` and `POST /api/build`, which `session_controller.ts:1190`, `:1209`, `:1215` call and the daemon answers 404 | functional | 3 |

**Batch MP.** `npm ci` (so `node_modules` holds Electron `^44.9.1`, not 44.4.5) and the by-path stream's docstring corrected to the roots the code allows (`server.py:5885–5915`). No logic changes.

**Done when** (sequence r3): each card's test passes; `/language` on the 559 MB record answers in under one second with lanes equal to today's (647 and 648 together); the watch sees `web/`.

## Stage 0. The renderer's one door: batch M0

No cards. Stage 0 is nine Move Function edits under today's names and transport plus a lint rule, which is mechanical work by the rule above. One batch, one commit:

1. Move each `fetch` and `EventSource` call in `web/reveal.ts`, `web/app/editor/FileTree.tsx`, `Centre.tsx`, `Search.tsx`, `LinesView.tsx`, `QuickOpen.tsx`, `BytesView.tsx`, `links.ts` and `web/reveal/transcript/AuthPromptCard.tsx` into a client module under `web/vm/`, unchanged in URL, method, body and error handling.
2. Add ESLint `no-restricted-globals` on `fetch` and `EventSource` everywhere but that module, with an empty baseline.
3. Carry the moved code's entries in `eslint-suppressions.json`, the complexity and dead-code baselines, `.jscpd.json` and the dependency-cruiser known violations.

**Done when:** `grep -rn -e 'fetch(' -e 'new EventSource' web` finds them only in the client module; commands 1 to 7, the pre-commit list and `gates:electron` exit 0; no baseline total rose.

## Stage 1. Safety net

Eight observation cards. 651 waits on 641 and 642; the rest can start now.

| Card | Files | Concept | Points |
|---|---|---|---|
| 651 | `harness/golden_master.ts`, its committed captures | capture the envelope sequence (seq, kind, payload) each pane receives for each committed harness record through today's `EventSource` path, and a comparator that reports one altered envelope | 5 |
| 652 | `tests/test_file_routes_characterization.py`, a fixture workspace | the ten file routes and the watch, as they answer today | 3 |
| 653 | `tests/test_pty_routes_characterization.py`, a scripted child | the four pty routes | 3 |
| 654 | `tests/test_reread_endpoints_characterization.py` | tasks, runs, children and language on committed records | 3 |
| 655 | `harness/shakeout/health_nav_characterization.ts` | `pollHealth`'s GET of `/`, the navigation filter (`main.ts:862–868`), the CSP | 3 |
| 656 | `harness/shakeout/window_trace_characterization.ts` | order and payloads of `STREAM_*` and the 37 editor signals for a scripted session | 3 |
| 657 | `harness/shakeout/connection_budget.ts` | six panes and an editor in the Electron shell; asserts a file read settles; fails today for the stated reason (from `repro/repro_budget.cjs`) | 5 |
| 658 | `harness/shakeout/baselines_connection.ts`, a results file | ⌘Q time on a busy page, W1 open time, main's own load (records checked per second, time in `readServerRecords`) | 3 |

**Done when** (sequence r3): altering one envelope makes 651 report it; 652 to 656 pass today; 657 fails today for the stated reason.

## Stage 2. Vocabulary and documents

| Card | Files | Concept | `pass_kind` | Points |
|---|---|---|---|---|
| 659 | `web/vm/signals/versions/current.json` (0.76 → 0.77), its rationale | `NEW_TAG_PROPOSED`: `RECORD_HOST_STARTED`, `RECORD_PORT_OPENED`, `RECORD_PORT_CLOSED`; parity gate passes | docs | 2 |
| 660 | `WORKING_AGREEMENT.md` | bridge mappings for `utilityProcess`, `MessageChannelMain`, `MessagePortMain`, `webContents.postMessage`, read from the installed typings after batch MP; canonical-home rows for `electron/record_host/` and `web/vm/electron_client.ts` | bridge | 2 |

The `emit_site` moves are ratified in the card that moves each emitter, not here.

## Stage 2a. The prototype

| Card | Files | Concept | Points |
|---|---|---|---|
| 661 | `prototype/` in this folder, a comparison script | main forks a utility process, relays one port to a window, the host streams one committed record over Node `http` and the Unix socket; the script compares with 651's Golden Master; kill the host mid-stream and record what the window sees | 5 |

**Done when:** zero differences, and the kill's effect is written into stage 3's requirements.

## Stages 3 to 9, at epic level

Detailed when each starts (rolling wave). The split between cards and batches is fixed now.

| Stage | Logic cards | Mechanical batch |
|---|---|---|
| 3. Record host and relay (Wave 0 carry) | host entry and fork with `STORE_ENV`; per-pane `MessageChannelMain` posted only to windows main created, and the preload's new function; `ElectronSubstrateClient.streamRecord` for a newly attached pane; host restart and the pane's reconnect; integration card (Golden Master, `STREAM_*` trace, ⌘Q baseline, checklist review) | none |
| 4. Record streams | switch every Electron pane to `ElectronSubstrateClient` for both stream methods; integration card with the W1 gate | none |
| 5. Watch and file service | one card per route group, Strangler Fig: watch; read, lines, bytes; list, find; diff; search, replace; write with `base_sha256` | none until stage 9 |
| 6. CLI sign-in | pty dependency decision and bridge mapping; host pty over the port. Milestone 1 after it | none |
| 7. Folds | one card each: tasks, runs, children, language; each with its equality test and the controller's call site. Milestone 2 | removing the re-read timers once every fold is live |
| 8. Discovery and the page | discovery in the host; daemon health route; navigation filter keyed to `file://`; `loadFile` with CSP `connect-src` and `_origin_ok` | none |
| 9. Removal | three cards, one per stated behaviour change: `/api/agent` with `demo_topologies.py`; the `/language off|on` display flag; the `interrupted` status | the route deletions in Mikado order (file routes and watch; pty routes, table, lock and threads; roster; static; by-path stream folded into the session stream route; five caches), one batch per route family, each after its gate moved. Milestone 3 |

## Order and branches

P's 641 and 642 first, then 651. Batch MP and batch M0 run beside stage P. Stage 2 runs beside stage 1; 661 needs 651, 659 and 660. Per sequence r3, one branch per stage in its own worktree, merged to `main` when its checks pass.

## Relation to the broader refactor

`../2026-12-02-substrate-ui-refactor/SEQUENCE-2026-12-02-substrate-ui-refactor.md` covers the whole app in fourteen stages; its stage 8 (transport) and stage 11 (one job per process) are this refactor. This plan executes those two; the other twelve stay in that folder's sequence.
