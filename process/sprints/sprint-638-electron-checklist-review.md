# Sprint 638 — the Electron checklist items no gate can read, reviewed and recorded

```yaml
---
id: 638
status: closed
phase: analysis-tooling wave E
pass_kind: docs
plan: process/planning/2026-12-03-analysis-tooling/PLAN-2026-12-03-analysis-tooling-r2.md (card E2)
---
```

## scope

Electron's security checklist has items a running gate cannot read: permission request handlers, limits on navigation and on new windows, validation of each IPC message's sender, `shell.openExternal` with untrusted input, custom protocols in place of `file://`, and the rest. Check each item of the checklist for Electron 44 against `electron/main.ts` and `electron/preload.ts`, once, and write the result as a review in the plan's folder: for each item, whether it applies, what the code does (file and line), whether it meets the item, and, where it does not, the gap stated exactly. Items sprint 637's gate and `csp_holds` already assert are listed as such, with the gate's name. The review is redone when either file changes (plan card F1 puts that trigger in the runbook). This card writes the review only; a gap it finds becomes its own card. Verifiable property: the review covers every numbered item of the checklist page, each with a file-and-line citation or "not applicable" and the reason.

**Verify first:** Electron's security checklist (electronjs.org/docs/latest/tutorial/security), every numbered item, and for each the API it names (electronjs.org/docs/latest/api/...). Cite the URL of each.

## prerequisites

- 637 (closed).

## context_files

- `../../../sdd-kit-3/AGENTS.md` is given to the builder separately; read it in full first.
- `electron/main.ts`, `electron/preload.ts` — read each in full.
- `harness/shakeout/electron_security.ts`, `harness/shakeout/csp_holds.ts` — what is already asserted.
- `WORKING_AGREEMENT.md` — "Documents" (a review is a working document in the plan's folder, named `REVIEW-YYYY-MM-DD-subject.md`, never edited after).

## signal contract

### Emits

None; a document.

### Consumes

- The two Electron source files.

### Invariants

- No code file changes.

## artifact contract

### Files created

- `process/planning/2026-12-03-analysis-tooling/REVIEW-2026-12-04-electron-security-checklist.md` — one section per checklist item, as the scope says; plain register; every claim cites a file and line or the checklist's own text.
- `process/signal_reports/sprint-638-report.md`.

### Files modified

- `process/planning/README.md` — the analysis-tooling row names the review.

### Content assertions

- The review has one entry per numbered checklist item, and each entry has a citation or a stated reason for "not applicable".

### Command exit codes

- `uvx pre-commit@4.7.0 run --all-files`: exit 0 (gitleaks reads the new file; report as not run if denied).

## observation contract

### Input fixtures

- `electron/main.ts`, `electron/preload.ts` at `HEAD`.

### Expected log substrings

- None.

### Expected runtime signals

- None.

### Expected screenshot / visual state

- None.

## done criteria

Every item of Electron's security checklist is checked against the app's main and preload code, and the result is on record with citations.

## notes

- Do not commit or push.

## self-review checklist

- [x] Scope is concrete and bounded.
- [x] `context_files` covers both source files and the gates already asserting items.
- [x] Signal contract's `Emits` is empty and says why.
- [x] Artifact contract is gradable: one entry per item, each cited.
- [x] Observation contract present (a document; none needed beyond the citations).
- [x] Sprint sweet spot: one new file and one index line; one concept.
