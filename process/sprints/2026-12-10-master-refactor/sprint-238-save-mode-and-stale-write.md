---
id: 238
card: hosts workspace H-18
status: pending
phase: 6
pass_kind: functional
---

# Sprint 238 — an editor save preserves permissions and refuses a changed file

## scope

Fix the service host's save in electron/service_host/write.ts: preserve an existing file's
mode, create a new file with 0666 filtered by the process umask, and refuse to overwrite
bytes another program changed while the record append was pending. The daemon copy
is deleted later and is not repaired here.

## prerequisites

Sprint 236, master store-1.

## context_files

Read only the kit AGENTS.md, this card, additional supervisor instructions and relevant
source, overriding the kit's broader startup reading.
- electron/service_host/write.ts and its public write types
- harness/file_service_parity.ts, especially exec.sh and write comparisons
- electron/main/__tests__/*.spec.ts only as needed for test conventions
- package.json for the focused test commands

## signal contract

### Emits

No new tag. Existing FILE_WRITTEN report remains for successful writes. A stale refusal
after append returns 409 and describes the record/disk discrepancy; it must not pretend
the save succeeded.

### Consumes

The file's original mode and bytes, the record append result, the bytes immediately
before rename, and the existing save/base-hash contract.

### Invariants

Never make a private temporary file readable by others. Do not change process.umask.
Keep encoding, BOM, byte counts and existing refusal behavior. No daemon-copy repair.

## artifact contract

### Files created

- electron/main/__tests__/service_write_mode.spec.ts

### Files modified

- electron/service_host/write.ts
- harness/file_service_parity.ts (only the write permission expectation and case)

### Content assertions

- Commit meaningful failing specs before the fix: 0755 and 0644 existing files retain
  their modes; a new file receives 0666 less the umask; a file changed during a held
  append yields 409 and retains the other program's bytes.
- Include the 0600 private-file case, inspecting the temporary file while append is held.
- Existing targets: open the temporary file 0600; after writing bytes and before rename,
  handle.chmod applies old mode & 0777 independently of umask.
- New targets: open 0666 and let open apply the umask. Tests may read a child process's
  umask; production must not set/read it through a process-global mutation.
- Re-read target bytes immediately before rename and compare to the prepared bytes.
  On change, remove the temporary file and return the stale refusal. Preserve the
  other program's data. The race between the last read and rename remains; document it.
- The append may already be recorded when this refusal happens. The response must say
  so, as the existing rename-failure answer does; do not silently discard that fact.
- In parity, explicitly save exec.sh and expect 0755 in both host worlds and 0600 in
  the daemon world. Assert the same permission policy for ordinary and new files
  under the inherited umask. Compare contents, tree structure, unchanged modes, and
  temporary file cleanup in all three worlds.
- New source and write.ts stay under 500 lines at 100 columns. The existing oversized
  parity harness stays at or below its current size baseline; do not split unrelated
  phases in this card. Full-word names, only module header/tool directives/command
  help comments. No baseline growth.

### Command exit codes

1. npx tsx --test electron/main/__tests__/service_write_mode.spec.ts: fails before,
   passes after.
2. npm run test:file-parity: 0 with explicit mode expectations for each write.
3. Required normal hooks and changed-file checks: 0.
No full test:unit, Python suite, all gates or packaging.

## observation contract

The focused spec drives writeInWorkspace with real scratch files and a controlled
append callback. Hold append, inspect the temporary mode, change the target from the
other actor, release append, assert 409, exact preserved bytes and no temporary file.
The file-parity harness drives the real service host and daemon. It checks final
modes against each implementation's write policy and compares the other outcomes
across worlds. Stop only processes created by these checks.

## done criteria

Red evidence precedes the fix, all focused specs pass, parity accounts for the
intentional permission policy difference on writes, and the outstanding
final-read/rename race is explicitly reported.

## notes

Before this change, tempFileWith opened at 0600 and rename preserved that mode.
The only stale check ran in prepare. The supervisor updates the working-agreement paragraph
recording this old defect and owns integration/registry entries.

## self-review checklist

- [x] One concept: correctness of the service host's save.
- [x] Failing behavior specs first and explicit observation.
- [x] No new vocabulary or daemon implementation.
- [x] Three files form one owner/spec/parity change; supervisor records rule 6 exception.
- [x] Minimal checks only.

## where to work

Use only the supervisor-assigned isolated paired worktree. Push each commit; no merge,
--no-verify, baseline increase or edits in another worker's checkout. Stage explicit paths.
If another file is essential, report before modifying it.

## signal report

Return red/green commit hashes, exact commands/exits/counts, permission and held-append
evidence, parity outcome and Rubber Duck Pass. Leave card closure to the supervisor.
One card, then report and stop.
