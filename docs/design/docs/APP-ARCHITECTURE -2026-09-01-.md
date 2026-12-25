# App Architecture — substrate as a package

*2026-08-31 · corrected model (supersedes the "intermediate layer" framing): there is no layer between substrate and the app, and no sidecar. **The app imports substrate as a package.** Logged as D62.*

## The model

One program. `import substrate` the way any Python program does — the app owns the process; the engine, kernel, records, and topologies are library calls, not a service it talks to. What the current web console reaches over HTTP+SSE, the app calls directly (start a session run, feed a UserMessage, subscribe to the record's event iterator).

```
the app (ships as one binary)
├─ substrate            ← imported package: kernel, records, session topology, replay, assay,
│                          AND the session registry (sprint 054: substrate.session_registry —
│                          SessionManifest rows persisted on disk at a base dir; create/get/
│                          by_name/list_all/update_status/rename; delegate binds it for
│                          standing-session routing)
├─ app state (its own module, NOT substrate's concern)
│   ├─ collections (EPHEMERAL, D68): what's open right now — things + layout, membership
│   │   automatic, ceases when closed; persisted whole across quit (restore, not save)
│   ├─ preferences: theme, type size, bindings
│   └─ window state
└─ UI shell (renders records + registry + app state)
```

## Rules

- **Layout is never provenance.** Registry/collection/prefs live in the app's own store (app data dir); records stay pure substrate artifacts on disk, written only by the engine. A record replays identically whether it ran in a pane or headless.
- **Rehydration**: an arrangement re-binds cells by session id — parked runs resume in-process; finalised/missing ones open as record lenses (view-only).
- **Versioning**: substrate is a pinned dependency of the app; the app updates it like any package. No dependence on a user's local substrate checkout.
- **Remote is optional, not architectural**: the daemon API remains what it is today — a way to reach a substrate elsewhere (a lab box). The app can speak it as an alternate transport behind the same internal interface, but the shipped default is in-process import.
- **FD-1 is RESOLVED**: rename ships — the registry supports it and the session subverbs already PATCH it (sprint 222/054). No daemon addition on the books.
- **The prototype's session behavior maps 1:1**: split-creates-a-session = registry.create; closing a pane never deletes = manifests persist on disk; records listing sessions = registry.list_all. The UI invented nothing here.
- **Mobile (D61)**: the phone app imports the same package where feasible or syncs records + app state as documents; same split — records are substrate's, arrangements are the app's.

## What this ships as (precedent, 2026-09-01)

- VS Code's category, not iTerm's: apps that are lenses over structured state (VS Code, Slack, Discord) ship web-tech UI in a desktop wrapper (Electron; multi-process so the UI never blocks); full-native is the norm only for glyph-grid terminal EMULATORS (Ghostty: Zig + native UI; iTerm2: Cocoa) racing a PTY renderer — not our workload. Our "terminal" is a designed transcript, not a PTY.
- Therefore: the React prototype IS the production UI (D60), wrapped (Electron proven / Tauri lighter — build-phase pick), the wrapper owns the real macOS menu bar (D63), and substrate imports in-process via a Python runtime packaged inside the app. One binary, no local checkout, no sidecar.

## Open

- Store choice for app state (JSON vs SQLite) — SDD vocabulary session.
- The internal interface name for "in-process vs remote substrate" (one seam, two transports).
- ~~Standing sub-agent sessions as registry rows~~ — already real: delegate routes into standing sessions via the registry (sprint 054 phase C).
