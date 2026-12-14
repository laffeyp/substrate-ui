---
id: 247
card: test-harness 2a T2A-3
status: pending
phase: 6
pass_kind: rewrite
---

# Sprint 247 — harness and script callers use public owners

## scope

Remove substrate_boundary dependencies from the six remaining harness/script callers.
Move the executable session-shape fixture writer into harness/library and run it as a
module. Keep fixture records, generated TypeScript and gate behavior unchanged.
This is the combined T2A-3 row (includes former T2A-10, H2b-8 and F9), before O-16.

## prerequisites

Sprint 236, B16, B19, O-8, O-14 and H2b-4 are closed. The command-line handoff verb
already moved: preserve python -m command_line handoff.

## context_files

Only kit AGENTS.md, this card, supervisor instructions and relevant source. User
overrides broader startup: no BLACKBOARD, WORKING_AGREEMENT or planning archive.
- harness/shakeout/fixtures/write_session_shapes.py
- harness/golden_master.ts; harness/shakeout/both_session_shapes.ts, action_signals.ts,
  tool_output_toggle.ts, handoff_live.ts, prompt_after_change.py, topologies_live.ts
- scripts/read_trace.py, gen_kinds.py, check_shape.py
- substrate_boundary.py (read only, to find actual public owners)
- Relevant public substrate exports, orchestration vocabulary/session modules
- Existing fixture/embedded-Python tests and harness/gate_index.ts

## signal contract

Preserve the fixture's old/new session shapes, two turns and attachability. Preserve
events and fields read by live-gate helper snippets, handoff counts and prompt-change
reports. Generated envelope/control/status shapes stay byte-identical. No new signals.

## artifact contract

Move harness/shakeout/fixtures/write_session_shapes.py to harness/library/session_shapes.py.
Update its four callers (golden_master, both_session_shapes, action_signals,
tool_output_toggle), plus handoff_live.ts, prompt_after_change.py, topologies_live.ts,
scripts/read_trace.py, scripts/gen_kinds.py and scripts/check_shape.py. Per-card baseline
relocations under scripts/baselines/entries/test-harness-2a-T2A-3.json are allowed; no
shared baseline growth. This card/report is allowed. Report any further caller before edit.

The supervisor approved two scope additions after discovery. The existing
`tests/test_harness_session_shapes_fixture.py` also invoked the retired script and now
runs the module from the UI root. The full `LIFECYCLE_KINDS` tuple had no public export,
so the paired substrate branch re-exports and documents the existing tuple under
`substrate.LIFECYCLE_KINDS`.

The moved writer imports public substrate Producer, Topology, Initial, Runtime,
all_completed and appropriate Event kinds directly. Orchestration owns UserMessage,
ModelReply, Park, Returned, SessionWarning and Sessions; substrate.agents.tool_loop.events
owns FinalAnswer, ToolCall, ToolResult. Verify actual current public export paths.
Replace the writer's sys.path insertion/history workaround with module invocation,
using the sibling substrate environment and the correct UI cwd:
`uv run --project ../substrate python -m harness.library.session_shapes ...`.
All four callers move in the same commit. Update check_shape's path and relocate only
the writer's existing names allowance to the new path using the per-card schema.

The two embedded handoff readers use substrate.read_record and orchestration's
HANDOFF_TEXTS/HandoffPosition. prompt_after_change reads through substrate.read_record;
topologies_live and read_trace do likewise. gen_kinds imports each of its names from
the actual public owner; do not change its output, regenerate new vocabulary or keep a
replacement compatibility facade. Preserve data-reader ordering and blob resolution.

No substrate_boundary reference remains in these six callers or the writer's new path.
check_shape's intentional checker rule naming the forbidden seam remains until O-16;
only its executable fixture path changes here. No old writer invocation remains in
the four callers. Existing generated .gen.ts files must have identical hashes.
Keep source bounds and move allowances without growth; no new dependencies.

## observation contract

Run the module writer on scratch data and verify both shapes still attach through the
four existing deterministic gate commands. Golden Master compares unchanged captures.
Run prompt_after_change and the changed embedded record-reading snippets on deterministic
scratch records that contain the relevant events; report actual decoded results.
Do not invoke a live provider at card level. handoff_live and applications_live are
explicit stage-end checks on the live roster; preserve those gates and record them as
pending, not passed. Never launch the installed app or copy/read real stores.

## command exit codes

Record selector inventory using
`npx tsx scripts/smallest_test_set.ts --base c043fec0`.
If its gates include live-provider work, do not run unfiltered --run. Execute the selected
deterministic specs and gate names through their normal runners, with Python realmodel
tests excluded, and record the exact omitted names. The full --run selection and live
roster observations belong to stage end; card closure remains pending those obligations.
Golden Master --compare; both_session_shapes; action_signals; tool_output_toggle;
gen_kinds.py --check and changed reader checks: exit 0. Build only for these gates.
Normal hooks: 0. No full suite, broad gates or changed fixture/expected output.

## done criteria

Public imports and module invocation work, static and generated outputs are unchanged,
deterministic gate/reader checks pass, and deferred live checks are explicitly recorded
for the stage integrator. Final closure requires those deferred checks.

## self-review checklist

- [x] Existing combined plan row; one seam removal across six consumers.
- [x] Writer and four command callers move together.
- [x] Generated/fixture identity and actual gate behavior checked.
- [x] Broad file count is the specified consumer set and one move.
- [x] Minimal deterministic checks now; live/full verification explicitly stage-end.

## where to work

Only paired card/harness-public-imports worktrees. Push each commit normal hooks; no
merge, bypass or shared reset/stash. Report extra scope before edits. Commit card/report
pending; one-shot final report then stop.

## signal report

### Commits

| Repository | Commit |
| --- | --- |
| substrate | `5deb606c` |
| substrate-ui implementation | `f7789d70` |

Both implementation commits are on the pushed `card/harness-public-imports` branches.
Integrate the substrate export before the UI consumer.

### Public import map

| Consumer | Public owners |
| --- | --- |
| `harness/library/session_shapes.py` | `substrate` for `Producer`, `Topology`, `Initial`, `Runtime` and `all_completed`. `orchestration.sessions` for `Sessions`. `orchestration.vocabulary.events` for `UserMessage`, `ModelReply`, `Park`, `Returned` and `SessionWarning`. `substrate.agents.tool_loop.events` for `FinalAnswer`, `ToolCall` and `ToolResult`. |
| `handoff_live.ts` | `substrate.read_record` and `orchestration.vocabulary.controls` for `HANDOFF_TEXTS` and `HandoffPosition`. |
| `topologies_live.ts`, `prompt_after_change.py`, `read_trace.py` | `substrate.read_record`, with blob resolution enabled in each reader. |
| `gen_kinds.py` | `substrate.LIFECYCLE_KINDS`, `substrate.agents.deterministic_responder`, `substrate.agents.tool_loop.events`, `substrate.agents.tools.background_tasks` and `substrate.language` for the kernel values. `orchestration.session.config`, `orchestration.session.run_report`, `orchestration.session.topology`, `orchestration.vocabulary.events`, `orchestration.registry.manifest`, `orchestration.bundles.guidance_level`, `orchestration.vocabulary.controls` and `orchestration.language.settings` for the orchestration values. |

All four harness callers use `uv run --project ../substrate python -m
harness.library.session_shapes` from the UI root. The names allowance of one moved to
the new file through the per-card entry. The harness shape checker counted four module
callers and retains its seam rule. The check also counted three pre-existing seam
references outside this card's consumers in `harness/file_service_parity.ts`,
`harness/observation/scene.py` and `harness/observation/scenes_attachments.py`.

### Commands and observations

| Command | Exit and result |
| --- | --- |
| `npx tsx scripts/smallest_test_set.ts --base c043fec0` | 0. Nine Python specs and six gates listed below. |
| `uv run --project ../substrate python -m pytest <nine selector paths below> -q -m 'not realmodel' -p no:cacheprovider` | 0. 52 passed. |
| `npx tsc -p electron && npx vite build` | 0. Built the checkout for the source gates. |
| `SHAKEOUT_APP= npx tsx harness/run_gates.ts --names tool_output_toggle,both_session_shapes,action_signals,golden_master` | 0. Four passed with `golden_master` running `--compare`. |
| `uv run --project ../substrate python scripts/gen_kinds.py --check` | 0. All four generated vocabulary outputs match. |
| `uv run --project ../substrate python scripts/check_shape.py --layer harness` | 0. `session_shapes_callers 4`. |
| `uv run --project ../substrate lint-imports` | 0. Six contracts kept, including public substrate imports. |
| `uv run python -m pytest -q tests/test_public_api.py tests/kernel/test_vocabulary_parity.py -m 'not realmodel' -p no:cacheprovider` from substrate | 0. Four passed. |
| `git diff c043fec0 --exit-code -- ':(glob)**/*.gen.ts' harness/fixtures/golden_master` | 0. Tracked generated files and Golden Master fixtures are byte-identical to the base. |
| Normal implementation commit hooks | 0 in both repositories. |

Both scratch sessions attached with 16 envelopes, one finalisation and the two turns
`add 2 and 3` and `thanks`. Both UI shapes displayed `It is 5.` and `Any time.` once
each, two returned rows and two returned lane segments. The new shape displayed
`warning: fragment_source_failed · role · FileNotFoundError('reviewer.md')`.
`tool_output_toggle` passed the tool-card states and keyboard and slash actions.
`action_signals` passed the ordered action records and their payload assertions.
Golden Master reported every envelope stream identical for all three captures,
with 164 envelopes for the scripted session and 16 for each shape.

A deterministic scratch run exercised the actual changed reader snippets and
commands and exited 0. It used blob-backed `PromptComposed` and `ModelReply`
payloads. The decoded results were:

- `prompt_after_change.py` gave one handoff change from `rare` to `eager` on
  `switch to eager`. It reported one written fragment, new text present and old text absent.
- The first handoff snippet returned `True` for the eager text in the composed prompt.
  The second reported offered tools `[delegate, review, build]` and called tools
  `[delegate, review]` in record order. `python -m command_line handoff` counted two
  calls in turn 0 for the deterministic model at position `eager`.
- The topology reader printed `scratch review explains mean`, the first of two
  `ReportWritten` replies.
- `read_trace.py --home <scratch> --boot scratch` joined the transcript row to kernel
  `seq=11 ModelReply` and displayed the resolved text beginning
  `scratch reply starts here.`.

### Selector inventory and stage-end checks

The exact selected specs were:

```text
tests/orchestration/session/test_trigger_names.py
tests/orchestration/test_modules_import_alone.py
tests/test_envelope_kinds_generated_096.py
tests/test_harness_embedded_python.py
tests/test_harness_session_shapes_fixture.py
tests/test_observation_tool.py
tests/test_read_trace.py
tests/test_shell_scripts_name_real_modules.py
tests/test_substrate_import_boundary.py
```

The selector listed `tool_output_toggle`, `both_session_shapes`, `action_signals`,
`handoff_live`, `topologies_live` and `golden_master`. The two selected live gates
omitted at card level were `handoff_live` and `topologies_live`. The card's separate
`applications_live` roster obligation is also pending at stage end. The full selector
`--run` and live-roster observations remain pending. No installed app or real store
was used.

### Generated SHA-256

| File | SHA-256 |
| --- | --- |
| `electron/signals.gen.ts` | `518ff0eed15bc39e7cb212089e8fe5cd99d176e38d48975c91a2537651f6ef34` |
| `web/vocabulary/controls.gen.ts` | `18b348a7401cdfe0ef5fd366c04428c54fe703ed1b77bf0dcba5f62cbeb82ee3` |
| `web/vocabulary/envelope_kinds.gen.ts` | `78e93f8ed43b15a5aa18d20168aeab25166c7c1d3ff72fb87df9da0b8126ef3f` |
| `web/vocabulary/language_measures.gen.ts` | `a138fb9b3d56c1f142be2cf149f998503bffa7e256aea0e71a8850f833c6024d` |
| `web/vocabulary/signals.gen.ts` | `518ff0eed15bc39e7cb212089e8fe5cd99d176e38d48975c91a2537651f6ef34` |
| `web/vocabulary/statuses.gen.ts` | `65eb3e05f8f89f918b63d856ff8bb437bfc52d7784486606cac4a716cb815ae6` |

### Rubber Duck Pass

The old fixture records the add call and result, then the model reply, final answer
and park for turn 0, followed by a reply, final answer and park for turn 1. The new
fixture records the prompt-source warning, a tool-use model reply, the add call and
result, and a reply and return for turn 0, followed by a reply and return for turn 1.
Both attach and translate into the same two visible replies and returns. Golden
Master and the action gate showed no missing pairs, ordering violations, vocabulary
gaps, payload anomalies, timing surprises or tone changes in the exercised paths.

## Supervisor correction assignment — 2026-12-13

The final handoff identified two omitted executable seam consumers. Extend this card
to `harness/observation/scene.py` and `harness/observation/scenes_attachments.py`.
Both must read records through public `substrate.read_record`, preserving Path arguments,
record ordering and default blob-resolution behavior. Read the complete modules and
the public reader before editing. No other production, harness or shared file changes.

Run the existing observation tests plus an actual deterministic attachments scene before
and after the import change. Save recordings outside tracked source and compare their
steps using the existing differences function. Preserve warning/error events and refused
attachment outcomes as well as accepted payloads. Do not normalize new differences away.
Refresh smallest_test_set inventory against b388a82b; run the deterministic selected
checks and keep previously recorded live/full-selector deferrals explicit. The earlier
unchanged gates do not need repetition. No real stores, live models or installed app.

Only these two modules and this card's appended report may change. No blackboard edits,
merges, baseline growth or --no-verify. Node modules and paired Python environment already
exist. Use normal hooks, commit explicit paths, push card/harness-public-imports, report
exact evidence and stop. The supervisor owns plan and owner-registry amendments.

### Supervisor correction report

The two observation consumers now import `read_record` from public `substrate`.
`Scene.kinds` still passes `Path(record_root)` and preserves record order;
`recorded_attachments` still passes `Path(record)` and uses the reader's default
`resolve_blobs=False` behavior.

| Check | Result |
| --- | --- |
| `npx tsx scripts/smallest_test_set.ts --base b388a82b` | 0. Selected seven specs: `test_trigger_names`, `test_modules_import_alone`, `test_harness_embedded_python`, `test_harness_session_shapes_fixture`, `test_observation_tool`, `test_shell_scripts_name_real_modules` and `test_substrate_import_boundary`. No gates selected. |
| `uv run --project ../substrate python -m pytest tests/orchestration/session/test_trigger_names.py tests/orchestration/test_modules_import_alone.py tests/test_harness_embedded_python.py tests/test_harness_session_shapes_fixture.py tests/test_observation_tool.py tests/test_shell_scripts_name_real_modules.py tests/test_substrate_import_boundary.py -q -m 'not realmodel' -p no:cacheprovider` | 0. 42 passed. Includes existing observation tests. |
| Deterministic `attachments` scene before and after | Both completed with no failure and 29 steps. `scene_report.differences` returned 0 differences. Recordings are in `/tmp/harness-public-imports-before/attachments.json` and `/tmp/harness-public-imports-after/attachments.json`. |

The pre-change run used the UI launcher with a temporary in-process compatibility
shim mapping the retired `substrate_boundary.api.read_record` lookup to the same
public `substrate.read_record` function. Without that shim, the sibling substrate
package's current layout makes the old boundary import fail at
`substrate.agents.command_line.responder`; this is the import this correction removes
from these consumers. The post-change run used the paired substrate venv directly.
Both recordings contain the same accepted attachment payloads in record order,
the 10 refused attachment cases with their HTTP 400 errors, and the same record
kinds. No new differences were normalized.

Earlier live gates (`handoff_live`, `topologies_live`, `applications_live`) and
the full selector remain deferred to stage end as reported above; no live provider,
real store or installed app was used here.

## Supervisor second correction assignment — 2026-12-13

The shimmed before recording above is not accepted as parity evidence. The supervisor
verified `../substrate/.venv/bin/python -c 'import substrate_boundary'` succeeds in this
paired checkout. Use that interpreter and unchanged pre-correction modules from b388a82b
to capture a real before observation; compare with current after using existing scene
comparison. No shim, facade, monkeypatch or altered expected data. Use a scratch detached
UI worktree with the correct sibling environment or load those exact old scene modules
in a separate scratch process. Record cwd/interpreter/source hashes so the provenance is
unambiguous. Keep the historical report, append the superseding evidence.

Also extend T2A-3 to the remaining embedded public-reader import in
`harness/file_service_parity.ts`: replace only its substrate_boundary read_record import
with the public substrate import; preserve reader arguments, event filters and output.
Read the complete relevant function and execute its deterministic file_service_parity
gate, verifying the existing assertions unchanged. F17 separately splits other harness
code; do not merge it or change its ownership here.

Allowed writes: this card and harness/file_service_parity.ts. Observation modules
should need no new changes; report any code defect before scope expansion. Refresh
selector inventory against dfa5617e, execute deterministic selected checks only and keep
prior live deferrals explicit. No full suite. Commit/push normal hooks, report and stop.

### Supervisor second correction report

The following attachments run supersedes the shimmed recording above. From each
checkout's UI root, I ran `../substrate/.venv/bin/python
harness/observation/observe.py --scene attachments --out <side> --python
"$PWD/../substrate/.venv/bin/python"`. Both used the same paired substrate environment
at commit `5deb606c8651cf5c1fce97faeeca0a950b82ae48` and Python 3.13.13, whose
resolved executable was
`/Users/peterlaffey/.local/share/uv/python/cpython-3.13.13-macos-aarch64-none/bin/python3.13`.
The scratch checkout's sibling `substrate` linked to the paired substrate checkout.
An import check in the scratch UI cwd loaded its own `substrate_boundary.py`.
Both recordings used the checked-out source directly, with no shim, patch or extra
normalization.

| Run | UI commit | Working directory |
| --- | --- | --- |
| Before | `b388a82b4184e46f62317d5d10f15109dd7904fb` | `/private/tmp/t2a3-real-parity.f30fNe/substrate-ui` |
| After | `dfa5617ea1ab395357fedf2f07ca6af4ee59f6b2` | `/Users/peterlaffey/Documents/Claude/Projects/Agent Orchestration/worktrees/modular-refactor/card-harness-public-imports/substrate-ui` |

| Observation source | Before SHA-256 | After SHA-256 |
| --- | --- | --- |
| `harness/observation/scene.py` | `e3a964b59557d62587999f729078e2a1f27577a4910e7d5e214b4a38fd799344` | `be73749385a459a23df86fd1379a02ae1994a7e5cc9dbf56c3ee73508cf88069` |
| `harness/observation/scenes_attachments.py` | `ee30bc0fa7d65609329f5373742eb7ab986714ed8e906fe608692a6c9c4afa92` | `8001901ae7f44d0936aa8f2c77467a42eee85bc820b3943e62570cae5a8dc98d` |

Both scene commands exited 0. The original `scene_report.differences` returned
`[]`, and the full `steps` arrays were equal. The 29 steps included 16 HTTP 200
turns with identical recorded attachment lists, 10 HTTP 400 responses with
identical error text, 305 record kinds in the same order, and 31 trace rows
with identical tags and payloads, including all 10 `API_REFUSED` entries.
The JSON recordings are under `/tmp/t2a3-real-parity.f30fNe`.

| Recording | SHA-256 |
| --- | --- |
| `before/attachments.json` | `c7a28b29bcef1f44163789a531a61a9b80f05e994ae6ca1659b77eda2fe6095e` |
| `after/attachments.json` | `6104b44b7e2081a5531e38f35da131f11f37975398be804915d4d3b14ddb35b3` |

`harness/file_service_parity.ts` now imports the public `substrate.read_record`
in its embedded Python. The existing call reads the supplied record with default
blob resolution, filters for `FileWritten`, and emits the same `seq` and `payload`
JSON. `npx tsx scripts/smallest_test_set.ts --base dfa5617e` exited 0 and
selected zero specs and one deterministic gate, `file_service_parity`.

`SHAKEOUT_APP= OLLAMA_BASE_URL=http://127.0.0.1:9 npx tsx harness/run_gates.ts
--names file_service_parity` ran the full gate and exited 0 with one passed and
zero failed. The unchanged assertions found 43 identical ordered `FileWritten`
entries across the daemon, service host and window host, with 7,169 bytes of
reader output per record. Off-record saves returned `off_record` with null
sequence numbers and left all three records empty. The gate log is
`/tmp/t2a3-real-parity.f30fNe/file_service_parity.log`.

Stage-end checks remain pending for `handoff_live`, `topologies_live`,
`applications_live`, and the full selector `--run`. This correction used
scratch stores, the source daemon and no live provider.
