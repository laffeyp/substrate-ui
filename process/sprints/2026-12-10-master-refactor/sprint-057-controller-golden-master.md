---
id: 57
card: controller G1 (new; a defect found at sprint 54)
status: pending
pass_kind: functional
---

# Sprint 57 — golden_master records nothing

## scope

`harness/golden_master.ts --compare` fails: on `modular-refactor` at `36fdaf51` it stops with "scripted-session session stream: the stream did not end within 30 s", and on `7accbe5d`, before the controller cards, it hung for an hour. The builder of sprint 54 found why: the harness replaces `ctrl.client` after the controller is built, but the controller's collaborators copied `client` into their host objects when they were built, so the wrap records nothing. Fix it so the gate passes, preferring the change that keeps one client per controller; remove `golden_master` from `knownFailing` in `harness/gate_index.ts` in the same commit.

Not yet dispatched.
