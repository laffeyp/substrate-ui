# SIGNAL_REPORT — Sprint 607

Logs: `runs/packaged/sprint-607-20261203-213019/` (git-ignored), `01`–`10`, each ending `exit=<n>`. No secret appears in any log, in `gitleaks-baseline.json` or here; every gitleaks command ran with `--redact`, and a grep of the logs, `process/`, `.github/`, the config and the baseline for a `ghp_` token of 20 or more characters returned nothing.

## 1. Observed

### scope_confirmation

> A gitleaks hook at release tag `v8.30.1` joins `.pre-commit-config.yaml` so a staged secret is refused at commit, and a new CI job scans the full history with the same gitleaks release so `--no-verify` is still caught on GitHub. The history held 42 findings; all are false positives and sit in `gitleaks-baseline.json` with a reason per group. No commit (the planted commit failed), no push, no BLACKBOARD edit.

### work_performed

- Read the card, `ci.yml`, `WORKING_AGREEMENT.md` ("External SDK bridge mappings", "Dependency policy"), 605's and 606's changes to the same config, and the gitleaks and pre-commit documentation named below.
- Added the `gitleaks` hook (`rev: v8.30.1`, `args: [--baseline-path, gitleaks-baseline.json]`) to `.pre-commit-config.yaml` and corrected the header comment.
- Scanned the history with the installed gitleaks 8.30.1, found 42 findings, classified each, and wrote them as a redacted baseline, `gitleaks-baseline.json`.
- Added job `secrets` to `.github/workflows/ci.yml`.
- Ran the card's commands and the planted secret.

### signal_trace

None. Hook and CI configuration only.

### signal_trace_tags

None.

## 2. Expected

> `Emits` is empty; none expected, none fired.

## 3. Delta

### Sources (Verify first)

- gitleaks `.pre-commit-hooks.yaml` at `v8.30.1`: https://github.com/gitleaks/gitleaks/blob/v8.30.1/.pre-commit-hooks.yaml. Three ids: `gitleaks` (`entry: gitleaks git --pre-commit --redact --staged --verbose`, `language: golang`, `pass_filenames: false`), `gitleaks-docker` (`language: docker_image`), `gitleaks-system` (`language: system`, needs a gitleaks on `PATH`). The hook uses the first, so nothing depends on `/opt/homebrew/bin/gitleaks`.
- pre-commit on `language: golang` (https://pre-commit.com/, language section): the hook repository's Go source is installed with `go install ./...` into an isolated GOPATH, and "new in 3.0.0: pre-commit will bootstrap go if it is not present". `go` is not on this Mac's `PATH`; the first run installed it into pre-commit's cache and built gitleaks (`02` shows `Installing environment for https://github.com/gitleaks/gitleaks`). Nothing system-wide.
- gitleaks README at `v8.30.1` (https://github.com/gitleaks/gitleaks/blob/v8.30.1/README.md) and `gitleaks git --help`: `--redact` (default 100%), `--baseline-path`, `--staged`, `--pre-commit`, `--log-opts`, `--verbose`, `--no-banner`, `-i/--gitleaks-ignore-path`. "A baseline can be any gitleaks report."
- gitleaks source at `v8.30.1`: `sources/git.go` (`NewGitLogCmdContext`: with no `--log-opts` the scan runs `git log -p -U0 --full-history --all --diff-filter=tuxdb`), `report/baseline.go` (`IsNew`: with `--redact` the `Match` and `Secret` fields are not compared; the other fields and the commit are), `detect/detect.go:296` (a fragment whose path equals the baseline path is skipped).
- actions/checkout README (https://github.com/actions/checkout/blob/v5/README.md, line 11): "Only a single commit is fetched by default ... Set `fetch-depth: 0` to fetch all history for all branches and tags."
- Release asset and checksum: `gitleaks_8.30.1_linux_x64.tar.gz`, listed in `gitleaks_8.30.1_checksums.txt` of the v8.30.1 release (`gh api repos/gitleaks/gitleaks/releases/tags/v8.30.1`). The plan's source quoted the hook command from a practitioner write-up; nothing was taken from it, and the command above is the project's own.

### The history scan and the baseline

`01` (no baseline, `--redact`): 1409 commits scanned, 68.89 MB, 13.6 s, `leaks found: 42`, exit 1. `04` (the CI command, with the baseline): `no leaks found`, exit 0. The baseline is that run's own JSON report (`03`), so the 42 entries equal the 42 findings (fingerprint sets compared: equal). All 42 have `Secret` `REDACTED`; none is unredacted. The file also carries each commit's author name, email and subject, because gitleaks's report format has those fields and `IsNew` compares them; the same data is in the repository's history.

Reasons, by group (33 + 9):

- 33 x `generic-api-key`, every one matching `APPLE_API_ISSUER=<value>` (25) or `APPLE_API_ISSUER = <value>` (8): the App Store Connect issuer UUID that `WORKING_AGREEMENT.md` ("External SDK bridge mappings") records as "Not a secret"; the one secret there is the `.p8` private key file, kept outside the repository, and no `private-key` finding exists in the history. The 33 appear because `WORKING_AGREEMENT.md` is archived whole into `process/archive/` at each round, so every archive copy adds the line, and `BLACKBOARD.md` quotes it five times. Apple's own page on the issuer ID was not fetched (developer.apple.com renders client-side); the basis is the project record, and the key that signs is the `.p8`.
- 9 x `sourcegraph-access-token`, in `process/planning/2026-11-04-editor-level/RESEARCH-2026-11-04-editor-level-and-modes*.md` (r1 to r8): a 40-hex-digit git commit hash inside a mirror URL (`.../commit/<hash>`), which has the shape of a Sourcegraph token. The line text was read with the hash masked; the three distinct lines are URL lists of Electron, whisper.cpp and similar mirrors.

Per finding (commit:line; the full fingerprint is `commit:file:rule:line` in the baseline):

| Rule | File | Count | commit:line |
| --- | --- | --- | --- |
| generic-api-key | `BLACKBOARD.md` | 8 | 7b6c4c86:620, 7b6c4c86:685, ee53899b:13, ee53899b:305, 99917e14:13, 99917e14:305, 8f19cf8b:774, 42006650:774 |
| generic-api-key | `WORKING_AGREEMENT.md` | 2 | ee53899b:125, 99917e14:125 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-06-17-to-2026-10-11.md` | 2 | 44033939:125, 4fcc3bfe:125 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-10-11-to-2026-11-05.md` | 1 | 0f0ed799:122 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-05-registry-pre-react.md` | 1 | 15447e7b:122 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-05-v0.6.md` | 1 | ae429538:122 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-05-v0.7.md` | 1 | 8f636bc8:129 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-06-v0.10.md` | 1 | 5d23d4a4:131 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-06-v0.11.md` | 1 | e2fe9742:131 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-06-v0.8.md` | 1 | b6994c8e:129 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-06-v0.9.md` | 1 | 52c5a4b3:131 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-07-v0.12.md` | 1 | 1606d665:131 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-07-v0.13.md` | 1 | 278830d8:131 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-07-v0.14.md` | 1 | ce3e66c7:131 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-07-v0.15.md` | 1 | ce3e66c7:131 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-07-v0.16-s365.md` | 1 | 6de31999:132 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-07-v0.16.md` | 1 | e01535bd:132 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-07-v0.17.md` | 1 | 7f7e20ee:132 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-08-v0.19.md` | 1 | 29fdae30:132 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-08-v0.23.md` | 1 | 6ba08830:136 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-08-v0.24.md` | 1 | 0af4da08:136 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-08-v0.25.md` | 1 | 4829a156:136 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-08-v0.26.md` | 1 | 9266de0f:136 |
| generic-api-key | `process/archive/WORKING_AGREEMENT-2026-11-08-v0.27.md` | 1 | 7288532b:136 |
| sourcegraph-access-token | `process/planning/2026-11-04-editor-level/RESEARCH-2026-11-04-editor-level-and-modes-r2.md` | 2 | 98a42c56:215, 98a42c56:222 |
| sourcegraph-access-token | `process/planning/2026-11-04-editor-level/RESEARCH-2026-11-04-editor-level-and-modes-r3.md` | 1 | 98a42c56:188 |
| sourcegraph-access-token | `process/planning/2026-11-04-editor-level/RESEARCH-2026-11-04-editor-level-and-modes-r4.md` | 1 | 98a42c56:225 |
| sourcegraph-access-token | `process/planning/2026-11-04-editor-level/RESEARCH-2026-11-04-editor-level-and-modes-r5.md` | 1 | 98a42c56:218 |
| sourcegraph-access-token | `process/planning/2026-11-04-editor-level/RESEARCH-2026-11-04-editor-level-and-modes-r6.md` | 1 | 98a42c56:212 |
| sourcegraph-access-token | `process/planning/2026-11-04-editor-level/RESEARCH-2026-11-04-editor-level-and-modes-r7.md` | 1 | 98a42c56:214 |
| sourcegraph-access-token | `process/planning/2026-11-04-editor-level/RESEARCH-2026-11-04-editor-level-and-modes-r8.md` | 1 | 98a42c56:244 |
| sourcegraph-access-token | `process/planning/2026-11-04-editor-level/RESEARCH-2026-11-04-editor-level-and-modes.md` | 1 | 98a42c56:136 |

### Plan gap found: future archives will trip the staged hook

`WORKING_AGREEMENT.md` is archived whole at each new round, and each copy adds the `APPLE_API_ISSUER=` line, so the next archive commit is refused by this hook with `generic-api-key`. The baseline cannot cover it (it matches the exact commit). Not fixed here: the card lists no `.gitleaks.toml`, and an allowlist is a security-relevant addition. A candidate was tested in a scratch directory with a random UUID, not the real one: `[extend] useDefault = true` and `[[allowlists]]` with `regexTarget = "match"` and `regexes = ['''APPLE_API_ISSUER''']` made `gitleaks dir` report `no leaks found` on a file holding `APPLE_API_ISSUER=<uuid>`, and still reported `leaks found: 1` on a `GITHUB_TOKEN=ghp_...` file. It names no value. Left for the Supervisor.

### Staged scan and the baseline file

Staged alone, `gitleaks-baseline.json` is refused by the bare hook command (`leaks found: 42`, its own `APPLE_API_ISSUER=REDACTED` lines), so the commit that lands it would fail its own hook. The hook therefore passes `--baseline-path gitleaks-baseline.json`, which makes gitleaks skip that file (`detect.go:296`). Checked three ways: by hand with the flag (`no leaks found`, exit 0); through the hook with the baseline and config staged (`09`: `Passed`, exit 0); and the plant, with the flag active, still refused (below).

### CI job

New job `secrets` (not a step in `web`): it needs only a full-history checkout of this repository, where `web` would also install the kernel, uv and Node, and a separate job leaves the existing checkouts' depth alone. Steps: `actions/checkout@v5` with `fetch-depth: 0`; download `gitleaks_8.30.1_linux_x64.tar.gz`, verify the sha256 `551f6fc8...470eb` (the release checksum file's value; `06` re-checked it against a fresh download: `OK`, and the archive holds `gitleaks`); run `gitleaks git --redact --verbose --no-banner --baseline-path gitleaks-baseline.json .`. `gitleaks` and `rev` are both 8.30.1. The Supervisor observes the job on the next push; the same command, with the Homebrew 8.30.1 binary, returned exit 0 locally (`04`). Local history is 1409 commits across all local branches; CI sees the branches that were pushed, a subset, and baseline entries for absent commits are inert.

### dual_contract_self_grade

**signal contract:** `Emits` empty; pass.

**artifact contract:**

| Command | Result | Log |
| --- | --- | --- |
| `uvx pre-commit@4.7.0 run gitleaks --all-files` | exit 0, `Detect hardcoded secrets....Passed`. The hook scans the staged diff and nothing was staged, so this pass is empty by construction; the plant is the evidence. | `02` |
| History scan, CI flags, local binary 8.30.1 | exit 0, `no leaks found`; without the baseline, exit 1, 42 | `04`, `01` |
| Plant: `zz_plant_secret.txt` with a random `GITHUB_TOKEN=ghp_` plus 36 characters, `git add`, `git commit -m plant` | exit 1, below | `08` |
| `uvx pre-commit@4.7.0 run --all-files` | exit 0, nine ids `Passed` (typecheck, signals, status-literals, eslint, ruff-check, ruff-format, gen-kinds, shellcheck, gitleaks) | `10` |
| YAML parse of `ci.yml` | exit 0, jobs `server-tests`, `web`, `secrets` | `05` |
| `.pre-commit-config.yaml` parse | exit 0 | `05` |
| `actionlint` 1.7.7.23 (`uvx --from actionlint-py`), extra; the Docker image failed with a daemon 500 | exit 0 | `07` |

Plant refusal, from `08`: `Detect hardcoded secrets....Failed`, `- hook id: gitleaks`, `- exit code: 1`, `Finding: GITHUB_TOKEN=REDACTED`, `Secret: REDACTED`, `RuleID: github-pat`, `File: zz_plant_secret.txt`, `Line: 1`, then `[pre-commit] BLOCKED`. The other hooks that ran passed, so gitleaks is the one refusal. `git commit` also needs `.pre-commit-config.yaml` staged (pre-commit refuses to run with it modified and unstaged), so it was staged beside the plant, then both unstaged with `git reset -q HEAD`. After: `zz_plant_secret.txt` does not exist; `git log -1` is `43c462a` as before; `git diff --cached` is empty; the working-tree modifications are intact (`git status`).

Content assertions: `rev: v8.30.1` is a release tag (`gh api repos/gitleaks/gitleaks/tags` lists it); `ci.yml` names the version in the install step (`gitleaks_8.30.1_linux_x64.tar.gz`, URL `v8.30.1`) and in the pinned sha256.

**overall:** pass.

### blackboard_append

Not written (forbidden by the brief). Entries for the Supervisor:

```
- **2026-12-03 agent-resolved** — gitleaks history scan runs as its own CI job, `secrets`, with a release tarball pinned by version and sha256. Decision: a separate job rather than a step in `web`; the 42 findings in the history (33 APPLE_API_ISSUER issuer-ID lines, 9 commit hashes in URLs) are baselined in gitleaks-baseline.json. Grounds: project — WORKING_AGREEMENT.md ("Not a secret"); SDD — plan r2 B4; practice — gitleaks README and v8.30.1 source (baseline, --redact), actions/checkout README (fetch-depth: 0). Revisit if: a baselined finding turns out to be a real secret, or the history is rewritten.
- **2026-12-03 open question** — The staged hook will refuse the next archive copy of WORKING_AGREEMENT.md (it re-adds the APPLE_API_ISSUER line). A .gitleaks.toml allowlist (regexTarget "match", regex APPLE_API_ISSUER) was tested in a scratch directory and works; adding it is the Supervisor's call.
```

## 4. Hypothesis

### rubber_duck_observations

No signals fired; the narration is the command record: a clean `Passed` that scanned nothing, a history scan red on 42, green with the baseline, and a plant refused by `github-pat`. Observations: (1) vocabulary gap, none; (2) a card gap, the baseline file refused by its own staged hook, `resolved-here` with `--baseline-path` in the hook's `args`; (3) a plan gap, future archives of `WORKING_AGREEMENT.md`, `recorded` as the open question above (a security-relevant allowlist the card does not name); (4) `uvx pre-commit run gitleaks --all-files` cannot fail by construction, so a green there says nothing.

### status_and_blockers

`status: complete`

### artifact_payloads

Files created: `gitleaks-baseline.json` (redacted gitleaks report, 42 entries), this report. Files modified: `.pre-commit-config.yaml` (gitleaks hook entry with `args`, header comment), `.github/workflows/ci.yml` (job `secrets`, header comment). `WORKING_AGREEMENT.md` is untouched: line 113 still says "seven hooks", and its "Dependency policy" does not name `shellcheck-py` or gitleaks (`AGENTS.md`: a new dependency updates the permitted list in the same turn); plan r2 card F1 covers the record, and no card here lists the file.
