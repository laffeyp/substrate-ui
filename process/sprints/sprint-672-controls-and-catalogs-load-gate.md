# Sprint 672 — end-to-end test: the short requests the bars and pages make, with the pool full

```yaml
---
id: 672
status: closed-partial
phase: connection refactor stage 1
pass_kind: observation
plan: process/planning/2026-12-04-connection-architecture-refactor/INVENTORY-2026-12-05-window-connections.md (gap: C02, C04, C05, C07, C08, C10, C19, C21-C24, C26-C29, D19; card 665)
---
```

## scope

Card 657 loads the loaders a pane spawn fires (`/api/models`, `/api/bundles`, `/api/workspaces`) and an attach. The window also makes these short requests, each from a bar, a page or a key, and no gate sends any of them while connections are busy; the gates that do (`controls_mid_session`, the `escape_*` family, `assay_page`, `studio_page`, `records_*`, `electron_deeplink`) run on an idle app:

| Request | Row | Made by |
|---|---|---|
| `GET /api/session` (the catalog) | C02 | the Records page opening; `/list` |
| `GET /api/sessions/by-workspace` | C08 | a picker row expanded; Records "more" |
| `POST /api/workspaces` | C07 | add workspace |
| `POST /api/session` | C10 | the first message in an unbound pane |
| `GET /api/assays`, `GET /api/assay/<name>` | C04, C05 | the Assay page |
| `POST /api/validate`, `POST /api/validate` then `POST /api/build` | C21, C22, C23 | the Studio page |
| `PATCH /api/session/<id>` | C24, C28 | `/length`, `/tone`, `/guidance`, `/handoff`; `/name` and the top bar's rename |
| `GET` then `PATCH /api/session/<id>` | C26, C27 | `/think` |
| `POST .../interrupt` | C29 | ^C, Esc |
| `POST .../end` | C19 | `/exit`, the end dialog, closing a pane with a live session |
| `GET /api/session/<id>` | D19 | a `substrate://session/` deep link |

In the Electron shell from source, on the deterministic driver: `PANES` (default 6) panes hold streaming turns as card 657 builds them, so the six connections are held. Then send each request above once, from the surface that sends it (a typed slash command, the page, the key, `win.webContents.send("deep-link", url)` from the harness for the link; `window.__vm.get(n).addWorkspace(path)` only where the native folder dialog is the trigger). Time each from the action to the window showing its answer, and name each request still pending at its bound. Bounds: 5 s each, 10 s for the Studio build (the route launches the topology). Assert every request settles within its bound and the page or bar shows the result.

Verifiable property: the gate prints each request's name, the trigger, the pool's occupancy when it was sent, and its time; it exits 1 naming the pending requests when a bound is missed. Today it must exit 1 (the pool is full); if it passes, it says so and gives the `PANES` count at which it first fails. It runs as `npm run gate:controls-load`, outside `gates:electron` until milestone 1, where it must pass and joins the chain.

## prerequisites

- 657 (the streaming-pane driver), 665.

## context_files

- `../sdd-kit-3/AGENTS.md`, read in full first.
- `WORKING_AGREEMENT.md`; `BLACKBOARD.md` decision entries from 2026-12-04 and its tail.
- `process/planning/2026-12-04-connection-architecture-refactor/INVENTORY-2026-12-05-window-connections.md` (whole) and `SEQUENCE-2026-12-05-connection-architecture-refactor-r7.md` (stage 4).
- `web/vm/session_controller.ts` (the methods named by the rows); `web/app/App.tsx` (`toggleSurface`, the picker's `toggle`, `newPane`); `web/app/state/records.ts`; `web/app/state/studio.ts`; `reveal.ts` (the deep link).
- `harness/shakeout/controls_mid_session.ts`, `studio_page.ts`, `assay_page.ts`, `electron_deeplink.ts`, `escape_interrupts_queued.ts`, `connection_budget.ts`, `harness/shakeout/lib/`.

## signal contract

### Emits

None new. Reads the tags each request's action writes (`SESSIONS_LOADED`, `WORKSPACE_ADDED`, `SESSION_OPEN_ACKED`, `ASSAYS_LOADED`, `SPEC_VALIDATED`, `SPEC_BUILT`, `TURN_INTERRUPTED`, `SESSION_RENAMED`, `SESSION_END_REQUESTED`, `DEEP_LINK_RECEIVED`).

### Consumes

- The files named under context_files.

### Invariants

- No tag outside `web/vm/signals/versions/current.json`; no status compared to a string literal.
- Nothing read from or written to `~/.substrate*`; the spec the Studio sends is written by the gate.

## artifact contract

### Files created

- `harness/shakeout/controls_load.ts`.

### Files modified

- `package.json`: `gate:controls-load`.

### Content assertions

- The gate prints one line per request in the table above (sixteen rows of the inventory: C02, C04, C05, C07, C08, C10, C19, C21–C24, C26–C29, D19): name, trigger, pool occupancy, time.
- `npx eslint harness/shakeout/controls_load.ts` and `npx tsc -p harness --noEmit` exit 0.

### Command exit codes

- `npm run gate:controls-load` runs to a verdict: exit 0 pass, 1 a bound missed with requests pending, 2 a failure with nothing pending.

## observation contract

### UI driving steps

- Six streaming panes; open Records, expand a workspace row; add a workspace; open a new pane and send a first message; open Assays and one report; open Studio, validate, build; in a streaming pane type `/length`, `/think on`, `/name`, press ^C; end one session; send a deep link.

### Expected log substrings

- The gate's own line per request.

### Expected runtime signals

- The tags listed under Emits, each in its pane's context.

### Expected screenshot / visual state

- One screenshot at the first miss.

## done criteria

Every short request the window makes from a bar or a page is sent with the pool full, and milestone 1 has the gate that must pass.

## self-review checklist

- [x] One verifiable property.
- [x] Context covers each surface that sends a request in the table.
- [x] No new tags.
- [x] Commands runnable.
- [x] Observation contract present.
- [x] Two files, one concept.
