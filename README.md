# substrate-ui

![A model orchestrator that hides nothing](.github/assets/substrate-ui-banner.png)

A model orchestrator that hides nothing. Substrate runs open models from Ollama, local and cloud, side by side with Claude Code, Codex and Grok Build, each pane with its own editor. Every prompt, tool call and reply is on the record, and the program running the session is legible, not hidden.

Site and download: [substrate-ui.org](https://substrate-ui.org). Beta, for macOS on Apple silicon.

## What you can do with it

Pick the model. The driver list carries every Ollama cloud and local model on the box, the three CLI agents (Claude Code, Codex and Grok Build), and a deterministic stand-in for scripted runs. The CLI agents sign in from inside the app's input bar.

Pick the workspace. Each pane runs in a workspace: a repo the model will work on, or a per-session sandbox. Resuming an existing session reattaches it to the workspace it opened in.

Set the guidance. The four levels — harness, low, medium, high — are four bundles of system-prompt text the model reads at session open. `harness` is Substrate's loop rules alone, for a CLI agent that carries its own instructions; the three `standard` levels add more writing guidance in each step up. Length (terse, normal, full) and tone (blunt, neutral, formal, dry) sit beside the level: each writes one or two sentences, the same on every model. A change mid-session rewrites the next prompt.

The window has five meta tabs:

- **stream + graph** — the event stream and the run-as-graph (one lane per Producer-instance firing, cohorts banded).
- **i/o** — the user messages, tool results and replies, by sequence number.
- **structure** — the authored shape of the running topology.
- **language** — one lane per measure (words, hedges, boosters, contractions, exclamations, LLM-words, em-dashes, bold spans, list items, positive emotion, opening restatement, closing offers, sentence length). Each lane runs turn by turn with drift marks where the detector alarms.
- **scene** — any 2-D payload field a topology emits (`game_of_life` fits).

Slash commands steer from the input bar: `/model`, `/bundle`, `/guidance`, `/length`, `/tone`, `/workspace`, `/isolate`, `/tools`, `/set`, `/fold`, `/language`, `/exit`, among others. Shift-ESC interrupts a running tool without ending the session.

Cmd-D splits a pane. Cmd-Shift-E flips a pane to an editor on its project, and the editor marks each change the model makes with the turn that made it. The session's `delegate` tool opens a child session as its own pane with the child's full controls.

Every event lands on an append-only log at `~/.substrate/sessions/<id>/record/`. Replay a session, diff two records, inspect a Producer's inputs and outputs at any seq.

## Install

Download the signed, notarized app from [substrate-ui.org](https://substrate-ui.org/download/Substrate.dmg), open the disk image and drag Substrate to Applications.

### Build from source

```
bash scripts/release/install-local-substrate.sh
npm ci
npm run pack:dev
ditto dist-electron/mac-arm64/Substrate.app /Applications/Substrate.app
xattr -dr com.apple.quarantine /Applications/Substrate.app
open /Applications/Substrate.app
```

The signed, notarized path is `scripts/release/release.sh --notarize --install`. `npm run pack:dev` builds the window, bundles the Python runtime and the kernel, and packages the app unsigned. The runbook has every step: `RUNBOOK-2026-12-24-project-r14.md` at the repo root.

## Dev

```
bash scripts/release/install-local-substrate.sh
npm run electron
```

Window title: "Substrate Dev". State at `~/.substrate-dev/`, separate from the installed app's `~/.substrate/`.

## Command line

`uv run --project . python -m command_line <verb>`, from this folder, runs `chat`, `daemon`, `session`, `bundle`, `builder`, `handoff` and `language`. The `substrate` command had these verbs until December 2026; it now runs, replays and reads topologies and their records.

## Architecture

The window is Electron over a Python HTTP backend. Electron spawns the backend on an ephemeral port, reads the port back from stdout, and loads the window.

| Path | What |
|---|---|
| `src/main/index.ts`, `src/main/menu.ts`, `src/shared/menu_commands.ts`, `src/preload/index.ts` | Spawns the backend, reads back the port, opens the window; the native menu; the bridge to the window. Compiled into `dist-main/`. |
| `server.py`, `backend/` | The HTTP backend: its listeners, its routes, the trace and the quit. `server.py` starts it. |
| `topologies/session/` | The session topology, `SessionTopology`, with its turns, child sessions, language analysis, records and workspace, built from the parts of the installed Substrate library. |
| `backend/applications/` | The applications a session's tools and the server's routes start: their manifests and bundles, their builders and their runs. The example topologies they run are installed with substrate. |
| `command_line/` | The verbs of `python -m command_line`. |
| `src/renderer/index.html`, `src/renderer/main.tsx`, `src/renderer/app/`, `src/renderer/window/`, `src/renderer/editor/` | The window: the page, the entry that mounts the React app, the app (`App.tsx`), its areas and the editor view. |
| `src/window_host/`, `src/service_host/` | Two utility processes of Electron: one for each window, which carries its requests and streams to the backend, and one for the app, which reads, searches and writes workspace files. |
| `src/renderer/controller/` | Per-pane controller. Signal vocabulary at `src/renderer/vocabulary/signals/versions/current.json`. |
| `src/renderer/views/transcript/` | The transcript's React tree. |
| `harness/shakeout/`, `harness/gates/` | Gates that drive the real window through Playwright's `_electron.launch`. `harness/gate_index.ts` puts the list of every gate together. |
| `harness/observation/` | A tool, not a gate: plays scenes against a served daemon of a checkout and writes what it answered, traced and recorded; `observe.py --compare A B` names each step two checkouts disagree on. |
| `tests/` | pytest: one folder for each of `backend/`, `command_line/`, `topologies/`, `harness/` and `scripts/`. |
| `scripts/release/release.sh` | The release pipeline. |
| `scripts/release/fetch-python-runtime.sh` | Bundles CPython and the kernel wheel. |
| `electron-builder.config.js` | macOS packaging. |

Python stdlib + `msgspec` + the Substrate kernel as a library. React 18 and CodeMirror 6, bundled from `node_modules`. Vite builds the window.

Substrate is a non-editable local dependency in this repository's own `.venv`; refresh it after
library edits with `scripts/release/install-local-substrate.sh`. The app uses its public names, and
the packages installed with it: `substrate_tools`, `substrate_language_models`, `substrate_assays`
and `example_topologies`. Language analysis belongs here, under
`topologies/session/language_analysis/text_measurement/`. The contracts of `.importlinter` and
`tests/test_substrate_import_boundary.py` hold that direction.
[Session and Substrate](docs/architecture/session-and-substrate.md) names every layer, the
topology's files, and the local package workflow.

## Tests

```
npm run test:py           # pytest
npm run test:unit         # vocabulary parity + node --test
npx tsx harness/vm_smoke.ts
npm run gates:electron    # chained Playwright gates
npm test                  # all of the above
```

Gates against a built bundle set `SHAKEOUT_APP=$APP` and `*_APP=$APP`.

```
uv run --project . python harness/observation/observe.py --compare A B   # before and after a change to a route
```

### UI test visibility

Electron tests render hidden by default, including input and screenshot checks.
Use `SUBSTRATE_TEST_SHOW_WINDOWS=1 npm run gates:electron` to watch without taking focus.
Native focus, OS keyboard, single-instance and installed-app coexistence checks are reported as skipped unless explicitly enabled with
`SUBSTRATE_TEST_DESKTOP=1`; this mode can interrupt the desktop and should run in an isolated desktop when unattended.
Normal app launches are unchanged. Rebuild an older packaged test app to get this behavior.

## Boundary

The backend binds `127.0.0.1`. A session's tools include `bash`, `edit_file`, `write_file` at the chosen workspace. Moving off loopback with `SUBSTRATE_UI_HOST` without authentication in front gives anyone on the network a shell at that workspace.

## Licensing and use

This project is licensed under the **PolyForm Noncommercial License 1.0.0**.
Source-available; noncommercial use only.

Permitted uses include personal, research, educational, hobbyist,
government, and nonprofit charitable use. Commercial use of any kind
is not permitted under this license. See `LICENSE` for the full text
and the additional statements on AI-mediated derivation that ride
alongside it.

### Position on machine learning

The licensor does not consent to the use of this software, its
documentation, or its records as training data for AI or machine
learning systems. Training crawlers should honor the `robots.txt` and
`ai.txt` at the repository root or any hosted docs site.

A reimplementation produced by exposing this codebase to an AI or ML
system is a derivative work and is subject to the PolyForm Noncommercial
License in full — that is, no commercial use of the derivative work.

See `LICENSE` Sections A and B for the full statement.
