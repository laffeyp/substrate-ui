---
id: 238
card: hosts workspace H-18
status: closed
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

## builder report and supervisor close — 2026-12-13

Red 5d449271eac7e25b7c896803db4ee91fbca20864; green
c0b37b08b1f6191dd1ade6b9b1b603a436e967b7. Both pushed with normal hooks.
The focused command `npx tsx --test electron/main/__tests__/service_write_mode.spec.ts`
exited 1 with five failures before, then 0 with five passes. Existing 0755 and 0644
modes survive; new files are 0640 under child umask 0027. Pending append temps stay
0600. A same-length outside edit and newly appeared empty target return 409, retain
exact outside bytes and remove the temporary file. The response discloses an edit
already written to the record. The child process isolates umask and loads the real
service-host module without a production Main-to-host import.

`npm run test:file-parity` exited 0 under inherited umask 0022: 3037 passing checks,
828 equal response hashes, 74 write rows and zero failures/differences. The executable
stays 0755 and 41 ordinary/new host writes are 0644; daemon writes and three delegated
saves remain 0600. All three records contain the same 43 FileWritten events. Whole-tree
byte/mode assertions and temporary-file checks remain. Final weighted size is 5369
against the unchanged 5370 baseline.

`npx tsc --noEmit -p harness`, `npx tsc --noEmit -p electron`, changed-file Prettier,
and `git diff --check 0a5610a0 HEAD` exit 0. Normal hooks passed both commits. Supervisor
read production and parity diffs and independently ran the five focused specs (exit 0).
The required `npx tsx scripts/smallest_test_set.ts --base 0a5610a0 --run` was initially
omitted, then independently run to completion: exit 0, five specs and file_service_parity
through the gate runner, 1 ok/0 failed. Log /private/tmp/card-save-mode-selected-tests.log.

Rubber Duck: each host route reports one FILE_WRITTEN for the 21-byte UTF-8 executable,
created=false, written=at_rest, seq=51. Held-append conflicts return 409 with no success
report. No missing pair, ordering, vocabulary or payload anomaly. The remaining change
between final read and rename can still be overwritten; source and agreement state it.
No new signal/dependency/baseline allowance. The working agreement records the new policy.

Closed after merge 3179f40670a67bbcdfa8e6541946c314667bf331, pushed with normal hooks,
and all four CI jobs passed: https://github.com/laffeyp/substrate-ui/actions/runs/49198684193 .
