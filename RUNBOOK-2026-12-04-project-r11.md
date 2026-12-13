# RUNBOOK — substrate-ui

*2026-12-04, round 11 (round 10, 2026-11-12, is `process/archive/RUNBOOK-2026-11-12-project-r10.md`). Earlier rounds: `process/archive/` and `process/planning/2026-10-11-before-distribution/superseded/`. Where this runbook and `../sdd-kit-3/AGENTS.md` differ, `AGENTS.md` governs.*

| Owner | the Architect (Peter Laffey) |
| --- | --- |
| Last updated | 2026-12-04 |
| Last run end to end | 2026-11-11, 22:03 — 22:16, no-Apple build + install, steps 1 — 20 all 0, build 1794463909; logs at `runs/packaged/sprint-486-20261111-220313/` (sprint 486). Test install: 2026-11-14, steps 1 — 20 and 17a all 0, Substrate Next build 1794724726 on kernel `6b92f483`; logs at `runs/packaged/sprint-351-20261114-223015/` (sprints 352, 353, 508). Round 11 sets no new row: no full chapter 5 run happened on branch `analysis-tooling`. Its runs were steps 1 — 7, all 0, at `runs/packaged/sprint-601-20261203T193459/` (sprint 601), and the hook list and `gates:electron` inside later cards. |
| Scope | `substrate-ui/` only |
| Depends on | `../substrate/` |
| Workspace | `../README.md` says what every item around this repo is and where moved items went |
| Methodology | `../sdd-kit-3/` (`../sdd-kit-4/` is not in use) |

---

## 1. Orientation

"Read" means `Read` of the whole file, unless a line below says otherwise.

### 1.1 The methodology

`CLAUDE.md` at this repo's root imports `../sdd-kit-3/AGENTS.md`, so Claude Code loads it at session start and again after a compaction. Read the entire kit — every file in `../sdd-kit-3/` (excluding `_prior-2026-10-29/` and `example/`). The reading order:

1. `AGENTS.md` — the working agreement (auto-loaded, but read it in full if compacted).
2. `foundations/01-signal-driven-development.md`, `02-sdd-practice.md`, `03-sdd-team-model.md`, `04-sdd-claude-design.md` — the four canon documents.
3. `grammar/README.md`, `grammar/PRINCIPLES.md`, `grammar/BOOTSTRAP.md` — the vocabulary discipline.
4. `TECHNIQUES.md` — the full catalog of named development techniques.
5. `ADDENDUMS.md`, `ADDENDUM_PROMPT.md` — addenda.
6. `templates/` — `SPRINT_CARD.md`, `SIGNAL_REPORT.md`, `BLACKBOARD.md`, `KIT_DIARY.md`, `WORKING_AGREEMENT.md`, `VOCABULARY.json`.
7. `handoffs/README.md`, `handoffs/TEMPLATE-handoff.md`.
8. `process-not-prompt-research.md`, `process-not-prompt-summary.md`.

Read the whole kit first; after that, the reading list in `AGENTS.md` ("What you read at session start") is enough.

### 1.2 The record for this repo

- `README.md`
- `CLAUDE.md` — names where the records live.
- `WORKING_AGREEMENT.md`
- `BLACKBOARD.md` — one append-only stream, newest entry at the bottom (the section "The BLACKBOARD protocol" of `../sdd-kit-3/AGENTS.md`). Read its header; then every decision entry (`grep -nE '^- \*\*[0-9-]{10} (user|agent-resolved)\*\*' BLACKBOARD.md`); then its end (`tail -n 60 BLACKBOARD.md`).
- `KIT_DIARY.md` — newest entry last. Read its end: `tail -n 120 KIT_DIARY.md`.

### 1.3 The current direction

- `process/planning/README.md` — the index of every piece of work, its status and its sprints. Read it whole.
- Each folder it marks open, every file in it (not its `superseded/`). On 2026-11-11: `2026-10-08-lens-audit/`, `2026-10-10-model-picker/`, `2026-10-11-before-distribution/`, `2026-11-05-editor-shared-work/`, `2026-11-09-code-editor/`, `2026-11-09-feature-breakdown/`, all under `process/planning/`.
- `process/planning/OPEN-ITEMS-2026-10-10.md`
- `process/BACKLOG.md`
- `process/methodology/2026-09-24-autonomous-build-topology.md`

Open a file in a folder the index marks closed only when a current document points to it.

### 1.4 The code

- `electron/main.ts`, `electron/menu.ts`, `electron/preload.ts`
- `server.py`
- `web/reveal.html`, `web/reveal.ts`, `web/app/` (`App.tsx`, its components, `editor/`, `state/`, `derive/`)
- `web/controller/`
- `web/reveal/transcript/`
- `harness/shakeout/`
- `tests/`

### 1.5 The build system

- `scripts/release.sh`
- `scripts/fetch-python-runtime.sh`
- `electron-builder.config.js`
- `package.json`
- `.pre-commit-config.yaml`, `.github/workflows/ci.yml` (the checks, chapter 8A)

### 1.6 The kernel

`../substrate/` has no runbook. Its `CLAUDE.md` imports the same kit and names its records under `process/`: `process/WORKING_AGREEMENT.md`, `process/BLACKBOARD.md`, `process/KIT_DIARY.md`.

---

## 2. Inventory

| Surface | Path |
| --- | --- |
| Electron main | `electron/main.ts` (compiled into `dist-main/`) |
| Backend | `server.py` |
| Window source | `web/` |
| Window built | `web/dist/` |
| Backend tests | `tests/` |
| Check list (commit hook and CI) | `.pre-commit-config.yaml`, run by `.githooks/pre-commit` |
| CI | `.github/workflows/ci.yml` (jobs `server-tests`, `web`, `audit`, `secrets`) |
| Baselines | `eslint-suppressions.json`, `scripts/complexity_baseline.json`, `scripts/dead_code_baseline.json`, `.dependency-cruiser-known-violations.json`, `gitleaks-baseline.json` (chapter 8A) |
| Client specs | `web/reveal/__tests__/*.spec.ts`, `web/app/__tests__/*.spec.ts`, `web/surface/__tests__/*.spec.ts`, `web/editor/__tests__/*.spec.ts`, `web/editor/codemirror/__tests__/*.spec.ts`, `web/editor/instrumentation/__tests__/*.spec.ts`, `web/controller/__tests__/*.spec.ts` |
| Gates | `harness/shakeout/*.ts` |
| Local bundle (unsigned) | `dist-electron/mac-arm64/Substrate.app` |
| Local Substrate Next bundle (unsigned) | `dist-electron-next/mac-arm64/Substrate Next.app` |
| Installed bundle | `/Applications/Substrate.app` |
| Installed Substrate Next | `/Applications/Substrate Next.app` |
| Identity records | `electron/identity.json` (one per install: name, bundle id, executable, store, link scheme) |
| Dev state | `~/.substrate-dev/` |
| Installed state | `~/.substrate/` |
| Test install state | `~/.substrate-next/` |
| App logs | `~/Library/Logs/Substrate/substrate.log` (`Substrate Dev/` when `SUBSTRATE_HOME` is set) |
| Test install logs | `~/Library/Logs/Substrate Next/substrate.log`; traces in `traces/<boot_id>/` beside it |
| Release logs | `runs/packaged/release-<stamp>-*.log` |

---

## 3. Prerequisites

- macOS, Apple silicon.
- `uv` on `PATH`.
- Node and `npm` on `PATH`. `package.json` names no `engines` minimum; this machine runs Node v25.9.0 and CI runs Node 22 (`actions/setup-node@v4`, `node-version: "22"`). The client-spec coverage gate reads differently under 25.9.0 (chapter 8A.4).
- `uvx` on `PATH` (it ships with `uv`): the commit hook runs `uvx pre-commit@4.7.0` and stops without it.
- `../substrate/` checked out beside this repo.
- First run of this repo: `npm install`.
- Release only: `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER` in the environment. The three non-secret identifiers sit in the section "External SDK bridge mappings" of `WORKING_AGREEMENT.md`; the private key lives at `~/.appstoreconnect/private_keys/AuthKey_<id>.p8`, `chmod 600`, uncommitted.

---

## 4. Pick a chapter

| Trigger | Chapter |
| --- | --- |
| First day on this repo | Orientation |
| "Does the current tree build and install?" | Build and install — no Apple |
| "Install a card's build to check it" | Build and install — no Apple (it replaces `/Applications/Substrate.app`; Substrate Next keeps running) |
| "A roadmap is done; roll it up to the build I work in" | Build and install Substrate Next |
| "Carry a Claude Code session into Substrate Next" | Continue a Claude Code session in Substrate Next |
| "Ship a signed, notarized build" | Build and release — with Apple |
| "Edit source and try it in a running app" | Day-to-day development |
| "Run only the automated checks" | Tests only |
| "What does a commit or CI run, and how is it run here?" | Checks |
| "Move code that a baseline lists" | Checks (8A.4, the first rule) |
| An installed Substrate crashed or hung | Troubleshooting |

---

## 5. Build and install — no Apple

Run from this repo's root. Each command's log goes to `runs/packaged/<sprint-id>-<stamp>/NN-<name>.log`. The bundle is unsigned. No step contacts Apple. The commit hook list (`uvx pre-commit@4.7.0 run --all-files`, chapter 8A.1) is a superset of steps 1 — 3 and of the signal parity in step 5; it is not a numbered step.

| # | Command | Exit | Notes |
| --- | --- | --- | --- |
| 1 | `uv run --project ../substrate ruff check .` | 0 | Lint. The hook `ruff-check` runs the same command on staged files. |
| 2 | `uv run --project ../substrate ruff format --check .` | 0 | Formatter. Fails if any file is out of format. The hook `ruff-format` runs it on staged files. |
| 3 | `uv run --project ../substrate python scripts/gen_kinds.py --check` | 0 | Generated kernel-name files are current. The hook `gen-kinds` runs it. |
| 4 | `npm run build` | 0 | `tsc --noEmit`, `tsc -p harness`, `tsc -p electron` into a cleared `dist-main/`, mypy on `server.py`, `eslint web/ harness/` against `eslint-suppressions.json`, `vite build` into `web/dist/`. |
| 5 | `npm run test:unit` | 0 | Signal-vocabulary parity (`npm run signals`, also the hook `signals`), then `npx tsx --test web/reveal/__tests__/*.spec.ts web/app/__tests__/*.spec.ts web/surface/__tests__/*.spec.ts web/editor/__tests__/*.spec.ts web/editor/codemirror/__tests__/*.spec.ts web/editor/instrumentation/__tests__/*.spec.ts web/controller/__tests__/*.spec.ts`. CI runs the specs as `npm run test:unit:coverage` under Node 22 (chapter 8A). |
| 6 | `npx tsx harness/vm_smoke.ts` | 0 | Controller against the harness's own server. |
| 7 | `npm run test:py` | 0 | `uv run --project ../substrate python -m pytest tests/ -q -p no:cacheprovider`. |
| 8 | `npm run pack:runtime` | 0 | `scripts/fetch-python-runtime.sh`: CPython 3.14.4, kernel wheel built from `../substrate` HEAD. A dirty kernel `src/` or `pyproject.toml` writes `build/python/VERIFICATION_BUILD` and marks the runtime not releasable. |
| 9 | `npm run pack:dev` | 0 | Runs steps 4 and 8 first, then electron-builder with `-c.mac.identity=null -c.mac.notarize=false`. The log prints `skipped macOS code signing  reason=identity explicitly is set to null`. Writes `dist-electron/mac-arm64/Substrate.app` and `Substrate-<v>-arm64.dmg`. |
| 10 | `SMOKE_UNSIGNED=1 SMOKE_DRIVER=deterministic SHAKEOUT_APP=$APP npx tsx harness/shakeout/packaged_app_smoke.ts` | 0 | `$APP = $PWD/dist-electron/mac-arm64/Substrate.app`. |
| 11 | `SHAKEOUT_APP=$APP SHAKEOUT_AXIS=C SHAKEOUT_RUNS=1 npx tsx harness/run_flows.ts` | 0 | Electron flows against the bundle. |
| 12 | `SHAKEOUT_APP=$APP SHAKEOUT_AXIS=A SHAKEOUT_RUNS=1 npx tsx harness/run_flows.ts` | 0 | Controller flows against the bundle. |
| 13 | `SHAKEOUT_APP=$APP npx tsx harness/shakeout/lifecycle_gates.ts` | 0 | F5 deep link, F6 Dock activate, F7 bad `SUBSTRATE_HOME`, F8 backend killed. |
| 14 | `SCROLL_APP=$APP npx tsx harness/shakeout/transcript_follow.ts` | 0 | |
| 15 | `SHAKEOUT_APP=$APP npx tsx harness/shakeout/tasks_gate.ts` | 0 | |
| 16 | `SHAKEOUT_APP=$APP npx tsx harness/shakeout/resume_ended_session.ts` | 0 | |
| 17 | `osascript -e 'tell application "Substrate" to quit'` | 0 or non-zero | Both allowed. Wait up to 60 s for the pid to go. Quitting ends every session in Substrate and stops their running commands, so run this chapter from a terminal or from Substrate Next, not from a session in Substrate. |
| 18 | `mv /Applications/Substrate.app ~/.Trash/Substrate-<old-CFBundleVersion>-replaced-<stamp>.app` | 0 | Only when `/Applications/Substrate.app` existed. |
| 19 | `ditto dist-electron/mac-arm64/Substrate.app /Applications/Substrate.app && xattr -dr com.apple.quarantine /Applications/Substrate.app` | 0 | Install. The bundle is unsigned, so there is no `codesign --verify` after. |
| 20 | `env -i HOME="$HOME" USER="$USER" PATH=/usr/bin:/bin:/usr/sbin:/sbin open /Applications/Substrate.app` | 0 | Launch with launchd's environment. A shell in a Substrate Next session carries `SUBSTRATE_HOME=~/.substrate-next`, and a plain `open` from it starts Substrate on Substrate Next's store (2026-11-14: its boot scan marked two live Substrate Next sessions interrupted). |

### 5.1 Verification

- `/Applications/Substrate.app/Contents/Info.plist`: `CFBundleVersion` is strictly greater than the trashed version (`electron-builder.config.js`, the `buildVersion` entry, lines 132 — 138). `SubstrateKernelCommit` equals `../substrate`'s HEAD. `SubstrateKernelVersion` equals the version in `../substrate/pyproject.toml`.
- `pgrep -f "/Applications/Substrate.app/Contents/MacOS/Substrate"` returns the main pid.
- `pgrep -f "/Applications/Substrate.app/Contents/Resources/python/bin/python3"` returns the backend pid.
- `~/Library/Logs/Substrate/substrate.log` tail reads `app boot`, `spawning server`, `server bound port=<n>`, `server up on http://127.0.0.1:<n>`.
- A Substrate window is visible with `titleBarStyle: hiddenInset`.

### 5.2 Rollback

```
osascript -e 'tell application "Substrate" to quit'
# wait for the pid to go
mv /Applications/Substrate.app ~/.Trash/
mv ~/.Trash/Substrate-<prior-CFBundleVersion>-replaced-*.app /Applications/Substrate.app
open /Applications/Substrate.app
```

---

## 5A. Build and install Substrate Next

Substrate Next is the build the work happens in, updated when a roadmap closes; Substrate takes each card's build. Substrate Next has its own name, bundle id (`com.greenrosesystems.substrate.next`), store (`~/.substrate-next`), data folder, logs (`~/Library/Logs/Substrate Next`) and link scheme (`substrate-next://`), from its record in `electron/identity.json`. It runs beside `/Applications/Substrate.app`; no step quits or changes that app. Steps 1–16 can run anywhere, a session in Substrate Next included: the gates launch the bundle with their own `SUBSTRATE_HOME` and `--user-data-dir`, so the running Substrate Next keeps its lock and sessions. Step 17 quits Substrate Next and stops every command its sessions started, so steps 17–20 run from a terminal or from a session in Substrate. A session's record stays in `~/.substrate-next/sessions/<id>/record/` across the reinstall; after step 20, `open "substrate-next://session/<id>"` resumes it in the new build. Run from this repo's root; per-command logs go to `runs/packaged/<sprint-id>-<stamp>/NN-<name>.log`. `$APP = "$PWD/dist-electron-next/mac-arm64/Substrate Next.app"`.

| # | Command | Exit | Notes |
| --- | --- | --- | --- |
| 1–8 | Steps 1–8 of "Build and install — no Apple" | 0 | Unchanged. |
| 9 | `npm run pack:next` | 0 | Builds with `SUBSTRATE_INSTALL=next` into `dist-electron-next/`, then renames the bundle to `Substrate Next.app` (electron-builder names it after its executable, `Substrate`). |
| 10–16 | Steps 10–16 of "Build and install — no Apple" with `$APP` as above | 0 | The gates launch the bundle with their own `SUBSTRATE_HOME`, as for the working bundle. |
| 17 | `osascript -e 'tell application "Substrate Next" to quit'` | 0 or non-zero | Quits only Substrate Next. Wait up to 60 s for its pid to go. Before 17a: while Substrate Next runs, the bundle 17a opens finds its lock held and quits. |
| 17a | `npx tsx harness/shakeout/two_installs.ts` | 0 | Needs Substrate running. Opens the new bundle beside it and checks that each keeps to its own lock, store and logs. |
| 18 | `mv "/Applications/Substrate Next.app" ~/.Trash/"Substrate Next-<old-CFBundleVersion>-replaced-<stamp>.app"` | 0 | Only when it existed. |
| 19 | `ditto "$APP" "/Applications/Substrate Next.app" && xattr -dr com.apple.quarantine "/Applications/Substrate Next.app"` | 0 | Install. |
| 20 | `env -i HOME="$HOME" USER="$USER" PATH=/usr/bin:/bin:/usr/sbin:/sbin open -g "/Applications/Substrate Next.app"` | 0 | Launch, in the background, with launchd's environment (step 20 of chapter 5 says why). |

### 5A.1 Verification

- `/Applications/Substrate Next.app/Contents/Info.plist`: `CFBundleName` Substrate Next, `CFBundleIdentifier` com.greenrosesystems.substrate.next, `CFBundleVersion` strictly greater than the trashed one.
- `~/Library/Logs/Substrate Next/substrate.log` tail reads `app boot`, `server up`; its trace's `APP_BOOTED` reads `app_name` Substrate Next.
- Substrate's main pid is the one it had before step 1, and its `server.jsonl` for its boot holds one `SERVER_STARTED`.

### 5A.2 Rollback

```
osascript -e 'tell application "Substrate Next" to quit'
# wait for the pid to go
mv "/Applications/Substrate Next.app" ~/.Trash/
mv ~/.Trash/"Substrate Next-<prior-CFBundleVersion>-replaced-"*.app "/Applications/Substrate Next.app"
open -g "/Applications/Substrate Next.app"
```

---

## 5B. Continue a Claude Code session in Substrate Next

A Claude Code session continues as a Substrate Next session: the server reads the session's file from its last compaction summary on, and the new session writes those turns at open as its earliest history (kernel session vocabulary § AD, § AF; kernel sprint 351; app sprints 494, 496, 497). Substrate Next must be running. `$SESSION_FILE` is `~/.claude/projects/<project folder>/<session id>.jsonl`; `$WORKSPACE` is the folder the session works in.

| # | Command | Exit | Notes |
| --- | --- | --- | --- |
| 1 | `PORT=$(grep -o "server up on http://127.0.0.1:[0-9]*" ~/Library/Logs/Substrate\ Next/substrate.log \| tail -1 \| grep -o "[0-9]*$")` | 0 | Substrate Next's server port, from its log. |
| 2 | `curl -s -X POST http://127.0.0.1:$PORT/api/session -H 'Content-Type: application/json' -d '{"driver": "claude", "name": "<name>", "workspace": "<$WORKSPACE>", "make_repository": false, "continue_from": {"tool": "claude_code", "path": "<$SESSION_FILE>"}}'` | 0 | Returns `session_id`. `make_repository: false` leaves a folder that is not a git repository as it is; without it the server makes the folder one. |
| 3 | `open "substrate-next://session/<session_id>"` | 0 | Opens the session in Substrate Next's first pane. |

### 5B.1 Verification

- `~/.substrate-next/sessions/<session_id>/continued_session.json` exists; its `provenance` names the file and its `summary_line`.
- Substrate Next's `server.jsonl` for its boot: `SESSION_CREATED` with `continued_from` `claude_code`.
- Its `window-1.jsonl`: `SESSION_ATTACH_STARTED` and `STREAM_ATTACHED` for the session, then `PANE_DRAWN` with `state` `session` and `connection` `connected`.
- `$WORKSPACE` holds no new `.git` when it had none.

The imported turns are history: the session's compaction drops the oldest of them as the conversation grows, as it drops its own.

---

## 6. Build and release — with Apple

`scripts/release.sh --notarize --install`, from this repo. Any stage fails, nothing lands. The stages, from the script's header (lines 14 — 27) and body (lines 65 — 88, where ruff, `gen_kinds.py --check`, pytest under an empty `HOME`, `npm run build`, `test:unit` and `vm_smoke` run):

| Stage | What |
| --- | --- |
| 1 clean trees | `git status --porcelain` on `substrate-ui/` (outside `runs/packaged/` and `captures/`) and on `../substrate/src/` + `../substrate/pyproject.toml`. Both must be empty. |
| 2 tests | substrate-ui pytest under an empty `HOME`, generated envelope kinds current, ruff check and format, `tsc` + `eslint` + `vite build`, `test:unit`, `vm_smoke`. |
| 3 bundled runtime | Step 8 of "Build and install — no Apple". |
| 4 electron-builder | Signs (and notarizes with `--notarize`); records `SubstrateUICommit` and `SubstrateKernelCommit` in Info.plist. |
| 5 signature | `codesign --verify --deep --strict` on the built bundle. |
| 6 gates against the built bundle | `smoke:packaged`, `shakeout:packaged` (Axes A, B, C), the lifecycle gates, the transcript scroll gate, the background-tasks gate. Anything a gate writes to real-`HOME` paths fails the release. A second `codesign --verify` after. |
| 7 install (`--install`) | Quit the running app, move the old bundle to the Trash, copy this one in, verify its signature where it landed. |

### 6.1 Verification

The Verification checks of "Build and install — no Apple", plus: `codesign --verify --deep --strict /Applications/Substrate.app` returns clean. `xcrun stapler validate` on the `.dmg` passes. `spctl --assess --type execute --verbose=4 Substrate.app` reports `accepted, source=Notarized Developer ID`.

### 6.2 Rollback

Ship a new build with a higher `CFBundleVersion`. A notary ticket cannot be withdrawn in the general case.

---

## 7. Day-to-day development

- `npm run electron` compiles `electron/` into `dist-main/` and runs `SUBSTRATE_HOME=$HOME/.substrate-dev electron .`. The app names itself "Substrate Dev". The backend is `server.py`, started as `uv run python server.py --port 0` in `../substrate` (`electron/main.ts`, the source branch of the spawn before the `spawning server` log line).
- Window source: edit `web/reveal.html`, `web/reveal.ts`, `web/app/**/*.tsx` and `*.ts`, `web/controller/*.ts`, `web/reveal/transcript/*.tsx`. The gates run the built window in `web/dist/`, so `npm run build` comes before a gate.
- Backend source: edit `server.py`, `session_errors.py`, `demo_topologies.py`. Restart `npm run electron`.
- Kernel source: edit `../substrate/src/substrate/`. The editable install picks it up.
- After a pull that changes `package.json` or `package-lock.json`, run `npm ci` before the next commit. The hook's `eslint` and `dead-code` checks load dev packages that only `npm ci` installs.

---

## 8. Tests only

- `npm run test:py` — pytest.
- `npm run test:unit` — vocabulary parity, then the client specs in `web/reveal/__tests__/`, `web/app/__tests__/`, `web/surface/__tests__/`, `web/editor/__tests__/`, `web/editor/codemirror/__tests__/`, `web/editor/instrumentation/__tests__/` and `web/controller/__tests__/`.
- `npm run test:unit:coverage` — the same specs under c8 with the coverage thresholds; run it under Node 22 (chapter 8A.4).
- `npx tsx harness/vm_smoke.ts` — controller against the harness's own server.
- `npm run gates:electron` — Axis C shakeout, then the lifecycle gates, then the rest of the chained Electron gates against source, among them `csp_holds` and `electron_security` (the four window settings on every window).
- `npm test` — `test:py`, `test:unit`, `vm_smoke`, `shakeout` (one run), `gates:electron`, in that order.
- `SHAKEOUT_APP=$APP ... run_flows.ts` and `*_APP=$APP ... .ts` — individual gates against a built bundle at `$APP`.

---

## 8A. Checks

Every check this repository runs, where it runs, the file that holds its baseline, the command that runs it here, and its pinned version. Sources: `.pre-commit-config.yaml`, `.github/workflows/ci.yml`, `package.json`, `.coveragerc`, `audit-ci.jsonc`, `.jscpd.json`, `knip.jsonc`, `.dependency-cruiser.cjs`, `stryker.config.json`, `setup.cfg` and `scripts/`, read on 2026-12-04 (branch `analysis-tooling`, sprints 600 — 638).

Three places run checks:

- **Hook.** `.githooks/pre-commit` (wired by `git config core.hooksPath .githooks`) runs `uvx pre-commit@4.7.0 run` on the staged files. It stops with "uvx is not on PATH" when `uvx` is missing.
- **CI.** `.github/workflows/ci.yml`, on every push and pull request. Four jobs, each given a read-only token (`permissions: contents: read`, sprint 639).
- **By hand.** A command run from this repo's root.

### 8A.1 The pre-commit list

The list is `.pre-commit-config.yaml`: thirteen hooks. CI job `web` runs the same list over the whole tree (`uvx pre-commit@4.7.0 run --all-files`), so a hook passes in both places or in neither. One hook by id: `uvx pre-commit@4.7.0 run <hook id> --all-files` (pre-commit's documented form, pre-commit.com: "To run individual hooks use `pre-commit run <hook_id>`").

| Hook id | What it checks | Baseline | Command | Pinned |
| --- | --- | --- | --- | --- |
| `typecheck` | `tsc --noEmit` over the TypeScript project | none | `npm run --silent typecheck` | `typescript` `^5`, resolved by `package-lock.json` |
| `signals` | every `emit` names a tag of the locked signal vocabulary (`scripts/check_vocabulary_parity.ts`) | none | `npm run --silent signals` | `tsx` `^4.23.12`, by `package-lock.json` |
| `status-literals` | no status compared to a string literal; the gate is the kernel's script and the hook fails, naming it, when `../substrate/scripts/check_status_literals.sh` is missing | none | `bash ../substrate/scripts/check_status_literals.sh *.py scripts web` | the kernel checkout beside this repo |
| `eslint` | `eslint web/ harness/`: `complexity` at 10, `id-length`, typescript-eslint `recommended-type-checked`, `rules-of-hooks`, `exhaustive-deps` | `eslint-suppressions.json` (bulk suppressions, matched by file path and rule; an unused one fails lint until `npx eslint web/ --prune-suppressions`, the form `eslint.config.mjs` gives) | `npm run --silent lint` | `eslint` `^10.11.0`, `typescript-eslint` 8.70.1, `eslint-plugin-react-hooks` 7.1.1 |
| `eslint-directive-reasons` | every `eslint-disable` comment in `web/`, `harness/`, `electron/` states its reason after `--` | none | `uvx pre-commit@4.7.0 run eslint-directive-reasons --all-files` | grep, no tool |
| `import-cycles` | no circular import among the modules of `web/`, `electron/`, `harness/` beyond the four known | `.dependency-cruiser-known-violations.json` (written by `npx depcruise-baseline web electron harness`) | `npm run --silent cycles` | `dependency-cruiser` 17.4.3 (18.x needs a Node this machine's 25.9.0 is not in) |
| `ruff-check` | `ruff check` on the staged Python files (`--force-exclude`) | none | `uv run --project ../substrate ruff check .` | ruff 0.15.17, from `../substrate/uv.lock` |
| `ruff-format` | `ruff format --check` on the staged Python files | none | `uv run --project ../substrate ruff format --check .` | ruff 0.15.17, from `../substrate/uv.lock` |
| `gen-kinds` | the four generated `web/controller/*.gen.ts` files match the kernel's vocabulary | none | `uv run --project ../substrate python scripts/gen_kinds.py --check` | the kernel's `uv.lock` |
| `complexity-python` | McCabe complexity at most 10 in the top-level Python modules and `scripts/*.py` (ruff `C901`) | `scripts/complexity_baseline.json` (27 functions on 2026-12-03; `--prune` rewrites it) | `uv run --project ../substrate python scripts/check_complexity.py` | ruff 0.15.17 |
| `dead-code` | unused TypeScript exports, files and dependencies (knip) and Python names (vulture), each finding keyed by file, kind and symbol | `scripts/dead_code_baseline.json`; `knip.jsonc` and `vulture_whitelist.py` hold what the tools cannot see; `--prune` removes stale entries | `uv run --project ../substrate python scripts/check_dead_code.py` | knip 6.51.0 (`package.json`), vulture 2.16 (`uvx`, `--min-confidence 60`) |
| `shellcheck` | every shell file except `harness/fixtures/` and `runs/` | none | `uvx pre-commit@4.7.0 run shellcheck --all-files` | `shellcheck-py` `v0.11.0.1-1` |
| `gitleaks` | `gitleaks git --pre-commit --redact --staged --verbose` over the staged diff | `gitleaks-baseline.json` (42 findings on 2026-12-03, each a false positive) and `.gitleaks.toml` (default rules plus one allowlisted value, the App Store Connect issuer UUID) | `uvx pre-commit@4.7.0 run gitleaks --all-files` | gitleaks `v8.30.1`, built from source by pre-commit |

`pre-commit` runs through `uvx` at 4.7.0 and is not a project dependency (`minimum_pre_commit_version: '4.7.0'`). Its local hooks use `language: unsupported`, which runs the command found on the machine.

### 8A.2 The CI jobs

Job ids and names as `.github/workflows/ci.yml` writes them. Actions: `actions/checkout@v5`, `astral-sh/setup-uv@v6`, `actions/setup-node@v4` with `node-version: "22"`.

| Job id | Job name | Step | Command | Baseline or threshold |
| --- | --- | --- | --- | --- |
| `server-tests` | server tests (real substrate.api) | Check out substrate-ui (all history, for diff-cover); Check out substrate (the library the console consumes); Install uv | `fetch-depth: 0` so `origin/main` exists | none |
| | | Install substrate (locked environment, with dev extras) | `uv sync --locked --extra dev --python 3.14`, in `substrate/` | `../substrate/uv.lock` (coverage 7.14.1, mypy 2.1.0) |
| | | substrate-ui tests (under coverage, branch) | `uv run coverage run --rcfile=../substrate-ui/.coveragerc --branch -m pytest ../substrate-ui/tests -q`, in `substrate/` | `.coveragerc` |
| | | Coverage floor (coverage report) | `uv run coverage report --rcfile=../substrate-ui/.coveragerc` | `fail_under = 74` in `.coveragerc` (total 74.4% on 2026-12-03); exit 2 under it |
| | | Coverage XML | `uv run coverage xml --rcfile=../substrate-ui/.coveragerc` | none |
| | | Coverage of changed lines (diff-cover) | `uvx diff-cover@12.0.0 ../substrate/coverage.xml --compare-branch=origin/main --fail-under=90`, in `substrate-ui/` | 90% of changed Python lines; diff-cover 12.0.0 |
| `web` | web (the pre-commit list, build, client specs) | Check out substrate-ui (all history, for diff-cover); Check out substrate; Install uv; Install substrate (locked environment, with dev extras); Set up Node; Install web deps (pinned by package-lock) | `npm ci` | `package-lock.json` |
| | | The pre-commit list (every hook, whole tree) | `uvx pre-commit@4.7.0 run --all-files` | the table in 8A.1 |
| | | Duplicate code (jscpd) | `npm run dup` | `threshold` 8.95 in `.jscpd.json` (8.95% duplicated, 4207 of 47014 lines, on 2026-12-03); jscpd 4.3.0 |
| | | Client unit specs (under coverage, thresholds) | `npm run test:unit:coverage` | c8 12.0.0, `--lines 41 --branches 80 --functions 78`, `--all` over `web/` (129 files); writes `coverage/lcov.info` |
| | | Coverage of changed lines (diff-cover, LCOV) | `uvx diff-cover@12.0.0 coverage/lcov.info --compare-branch=origin/main --fail-under=90` | 90% of changed TypeScript lines |
| | | Build (tsc, eslint, vite) | `npm run build` | none |
| `audit` | audit (audit-ci over npm audit, high and above) | Check out substrate-ui; Set up Node; Install web deps (pinned by package-lock) | `npm ci` | none |
| | | Dependency advisories (audit-ci, high and above, tar allowlisted) | `npx audit-ci --config audit-ci.jsonc` | `audit-ci.jsonc`: `high: true` and 18 tar advisory ids; audit-ci 7.1.0 |
| `secrets` | secrets (gitleaks over the full history) | Check out substrate-ui (all history) | `fetch-depth: 0` | none |
| | | Install gitleaks 8.30.1 | `curl` of `gitleaks_8.30.1_linux_x64.tar.gz`, checked against its sha256 | the release's own checksums file |
| | | Scan the history | `gitleaks git --redact --verbose --no-banner --baseline-path gitleaks-baseline.json .` | `gitleaks-baseline.json` |

A step runs only while every earlier step in its job succeeded, so the order inside `web` decides what a failure hides: the measuring steps (jscpd, specs under coverage, LCOV diff-cover) sit before the build, so a failing build no longer skips them. `audit` and `secrets` are jobs of their own for the same reason.

### 8A.3 By hand

| Command | What it does | Baseline | Pinned |
| --- | --- | --- | --- |
| `bash scripts/mutate_changed.sh` | Mutation testing of the files changed against `origin/main`: TypeScript under `web/` through StrykerJS (`stryker.config.json`, tap runner), top-level Python modules and `scripts/*.py` through mutmut (`setup.cfg`). Too slow for a hook or CI. | none; it prints a mutation score and the survivors | StrykerJS 10.1.1; mutmut 3.10.0, through `uv run --project ../substrate --with mutmut==3.10.0` |
| `npm run knip` | knip alone, without the baseline comparison | `knip.jsonc` | knip 6.51.0 |
| `npm run dup`, `npm run cycles`, `npm run lint`, `npm run signals`, `npm run typecheck` | One check each, as the list or CI runs it | as in 8A.1 and 8A.2 | as in 8A.1 and 8A.2 |
| `npm run test:unit:coverage` | The client specs under c8 with the thresholds; run under Node 22 (below) | thresholds in `package.json` | c8 12.0.0 |
| `npm run test:unit`, `npm run test:py` | The specs and pytest without coverage | none | none |
| `npm run gates:electron` | Electron gates against source; `csp_holds` and `electron_security` (the four window settings, sprint 637) are in the chain | none | Electron `^44.9.1` |
| `uv run --project ../substrate python scripts/check_complexity.py --prune`, `... check_dead_code.py --prune` | Rewrite a baseline without its stale entries; never add one | their baseline files | the kernel's `uv.lock` |
| `npx eslint web/ --prune-suppressions` | Remove unused ESLint suppressions (the form `eslint.config.mjs` gives; `npm run lint` covers `web/ harness/`) | `eslint-suppressions.json` | `eslint` `^10.11.0` |

### 8A.4 Rules the chapter's checks follow

- **Baselines follow moved code.** The ESLint suppressions, the complexity baseline, knip's ignores and the dead-code baseline, the duplicate-code threshold and dependency-cruiser's known violations name file paths, and the refactor moves code between files unchanged. A card that moves code carries the moved code's baseline entries to the new paths in the same commit, and no baseline's total rises. A tool's "suppress everything" command is not a way to carry entries: it also baselines every new finding the card added (`process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md`, Scope; a card's grade checks the totals).
- **The client-spec coverage gate runs under Node 22, as CI does.** `npm run test:unit:coverage` reads function coverage 78.19% under Node 22.23.5, which CI's `node-version: "22"` resolves to, and 76.13% under this machine's Node 25.9.0, against a threshold of 78 (`BLACKBOARD.md`, 2026-12-03). The lockfile is not the cause. The LCOV covered-or-not set is identical across runs; per-line hit counts differ in `web/reveal/__tests__/batch_fold.spec.ts` (sprint 621), which diff-cover does not read.
- **Two things are outside every dependency scanner here.** The bundled CPython 3.14.4 (`PY_VER` and `PY_TAG` 20260414 in `scripts/fetch-python-runtime.sh`) and the kernel's `uv.lock`, which lives in `../substrate`. `npm audit` and Dependabot read `package-lock.json` (`.github/dependabot.yml`: `npm` and `github-actions`, weekly).
- **The Electron checklist review is redone when `electron/main.ts` or `electron/preload.ts` changes.** The review: `process/planning/2026-12-03-analysis-tooling/REVIEW-2026-12-04-electron-security-checklist.md` (13 of 20 items met, 2 not applicable, 5 gaps). The gate `harness/shakeout/electron_security.ts` covers the four window settings only.
- **The tar advisories in `audit-ci.jsonc` are revisited when `node-gyp` or `app-builder-lib` releases a version whose `tar` range includes 8.x.** The file lists 18 ids, all fixed only in tar 8, and its header gives the reason: `node-gyp` 12.4.0 `lib/install.js:233` calls the stream form of `extract`, which tar 8 removed (sprint 632). On that release, upgrade, then delete every id; audit-ci prints an allowlisted id the audit no longer finds.
- **Audit-ci's allowlist is the only exemption.** Any other advisory at high or critical fails the `audit` job.

### 8A.5 GitHub-side scans

Turned on for `laffeyp/substrate-ui` on 2026-12-04 with `gh api` (`BLACKBOARD.md`, plan card D9). Five are on; each reads back as enabled.

| Scan | Where the result is read |
| --- | --- |
| CodeQL (default setup; `javascript-typescript`, `python`, `actions`) | `gh api repos/laffeyp/substrate-ui/code-scanning/alerts`; setup: `gh api repos/laffeyp/substrate-ui/code-scanning/default-setup` (`state` `configured`). First run `47303947757`: 74 open alerts; the three `actions/missing-workflow-permissions` alerts are the subject of sprint 639. |
| Secret scanning | `gh api repos/laffeyp/substrate-ui/secret-scanning/alerts` (an empty list on 2026-12-04); setting: `security_and_analysis.secret_scanning` in `gh api repos/laffeyp/substrate-ui` |
| Push protection | `security_and_analysis.secret_scanning_push_protection` in the same call |
| Dependabot alerts | `gh api repos/laffeyp/substrate-ui/dependabot/alerts` |
| Dependabot security updates | `security_and_analysis.dependabot_security_updates` in `gh api repos/laffeyp/substrate-ui` |

---

## 9. Working with the Architect

- Each ask is written into the roadmap and `process/planning/OPEN-ITEMS-2026-10-10.md` before work on it starts (`WORKING_AGREEMENT.md` line 162).
- During live app testing: finish one item, report, stop.
- A narrow ask changes only what it names.
- Writing: plain register, every sentence a fact, active voice.
- Memory: `~/.claude/projects/-Users-peterlaffey-Documents-Claude-Projects-Agent-Orchestration/memory/`.

---

## 10. Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `fetch-python-runtime.sh`: "source mode runs Python X.Y.Z; this script bundles 3.14.4" | `../substrate`'s `uv run python` is a different version | Align `uv.lock` and `.python-version` in `../substrate`, or bump `PY_TAG`/`PY_VER` in the script |
| `fetch-python-runtime.sh`: `VERIFICATION BUILD` | `../substrate/src/` or `pyproject.toml` is dirty | Commit the kernel, or accept the unsigned bundle marked not releasable |
| `pack:dev`: `build/icon.icns` not found | Icon not generated | `uv run python scripts/make_icon.py` |
| `packaged_app_smoke.ts`: "wrong team: expected TeamIdentifier=…" | Unsigned bundle | Pass `SMOKE_UNSIGNED=1` on the no-Apple path |
| `packaged_app_smoke.ts`: "stale build" | A source file is newer than the bundle | `npm run pack:dev` |
| `packaged_app_smoke.ts`: "driver <name> not in /api/models roster" | `SMOKE_DRIVER` names a driver not installed | Omit the env var, or pass `deterministic` |
| A gate: "port <n> already bound (pid <p>)" | Another process owns the shakeout port | Stop the pid the error names, if it is one this session started |
| `osascript ... Substrate quit`: "User canceled" | A modal is open in the running app | Dismiss it by hand; rerun step 17 |
| Window does not appear after `open` | Backend crashed at startup | Read `~/Library/Logs/Substrate/substrate.log` (Substrate Next: `~/Library/Logs/Substrate Next/substrate.log`) |
| A Substrate Next launch quits at once | Another Substrate Next holds its lock in `~/Library/Application Support/Substrate Next/` | Quit the running one (5A step 17) first |
| `POST /api/session` with `continue_from`: 400 | The tool is not `claude_code`, the file is missing, or it holds no message | Name the session's `.jsonl` file by its full path |
| `screencapture: could not create image from display` | The shell lacks Screen Recording permission | System Settings → Privacy & Security → Screen Recording → add the shell |
| `ruff format --check .` exits 1 | A Python file written out of format | `uv run --project ../substrate ruff format .` and commit; required for a release |

### 10.1 Known failures on the current tree (from `BLACKBOARD.md`, 2026-12-03 and 2026-12-04; branch `analysis-tooling`)

- The packaged-app smoke test (`harness/shakeout/packaged_app_smoke.ts`) fails some runs on the same bundle: with vite 8, first bundle, 2 of 4 runs (a dropped first typed character; a timeout at line 303); with vite 5.4.21, 1 of 8 (`[data-model-row=...]` not found in `bindPaneAsUser`); with vite 8, second bundle, 8 of 8 passed. Machine load (15 to 23 on 18 cores) does not track it. The mechanism is in the app's startup and input path (`web/`, `electron/`), not in the tooling; re-visit with the refactor's stage 0 tests.
- `npm run test:unit:coverage` under Node 25.9.0 reads function coverage 76.13% against a threshold of 78 and exits 1; under Node 22 it reads 78.19% (chapter 8A.4).

---

## 11. Rollback across chapters

- Install of Substrate: the Rollback steps of "Build and install — no Apple".
- Install of Substrate Next: the Rollback steps of "Build and install Substrate Next".
- Release: the Rollback note of "Build and release — with Apple".
- Python runtime bundle: `rm -rf build/python build/python-native dist-electron && npm run pack:dev` (which runs `pack:runtime`).
- Dev state: `rm -rf ~/.substrate-dev`.

---

## 12. Escalation

- A sprint cannot close on the three grounds in the section "Resolve-and-record" of `../sdd-kit-3/AGENTS.md` → ask the Architect in chat; keep working on independent work.
- A gate reports a defect the sprint card does not name → append a `surfaced` entry at the end of `BLACKBOARD.md` in the same turn, and say so in chat.
- A production incident on the installed app → read `~/Library/Logs/Substrate/substrate.log` first; `~/.substrate/sessions/<id>/record/events-*.jsonl` holds the per-session record. For Substrate Next: `~/Library/Logs/Substrate Next/substrate.log` and `~/.substrate-next/sessions/<id>/record/`.

---

## 13. Conventions

- The eight-word vocabulary binds the window's user-facing text (the section "Tone canon" of `WORKING_AGREEMENT.md`): Producer, Bus, View, Predicate, Trigger, Route, TerminationPolicy, Topology.
- `BLACKBOARD.md` and `KIT_DIARY.md` are append-only: new entries go at the end; nothing above is edited.
- Documents follow `WORKING_AGREEMENT.md `## Documents``: one folder per piece of work under `process/planning/`, listed in `process/planning/README.md`.
- No in-place edits to planning files, docs, specs, memory bodies, or this runbook. New round, new file.
- No `rm` or `rmdir` on committed artifacts.
- A card that moves code carries the moved code's baseline entries to the new paths in the same commit, and no baseline total rises (chapter 8A.4).
- No `Co-Authored-By: Claude` trailer. No "Generated with Claude Code" footer.

---

## 14. References

- `scripts/release.sh`, `scripts/fetch-python-runtime.sh`, `electron-builder.config.js`, `package.json`, `electron/main.ts`, `WORKING_AGREEMENT.md`
- `.pre-commit-config.yaml`, `.github/workflows/ci.yml`, `.coveragerc`, `audit-ci.jsonc`, `.jscpd.json`, `knip.jsonc`, `.dependency-cruiser.cjs`, `stryker.config.json`, `setup.cfg`, `scripts/mutate_changed.sh`, `scripts/check_complexity.py`, `scripts/check_dead_code.py`
- `process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md`, `REVIEW-2026-12-04-electron-security-checklist.md` (same folder)
- `process/sprints/sprint-190-build-release-runbook.md`: the sprint that wrote "Build and install — no Apple"

---

## 15. Session startup

Copy-paste this at the start of a session on this repo.

```
Read the entire sdd-kit-3 first (section 1.1 has the file list and reading order). Then read, each in full unless a line says otherwise:

1.  README.md
2.  WORKING_AGREEMENT.md
3.  BLACKBOARD.md — the header; every decision entry (grep -nE '^- \*\*[0-9-]{10} (user|agent-resolved)\*\*' BLACKBOARD.md); then the end (tail -n 60 BLACKBOARD.md)
4.  KIT_DIARY.md — the end: tail -n 120 KIT_DIARY.md
5.  process/planning/README.md — the index of every piece of work
6.  Each folder the index marks open, every file in it (not its superseded/)
7.  process/planning/OPEN-ITEMS-2026-10-10.md
8.  process/BACKLOG.md
9.  process/methodology/2026-09-24-autonomous-build-topology.md
10. electron/main.ts, electron/menu.ts, electron/preload.ts, server.py
11. web/reveal.html, web/reveal.ts, web/app/, web/controller/, web/reveal/transcript/
12. harness/shakeout/, tests/
13. scripts/release.sh, scripts/fetch-python-runtime.sh, electron-builder.config.js, package.json, .pre-commit-config.yaml, .github/workflows/ci.yml
```
