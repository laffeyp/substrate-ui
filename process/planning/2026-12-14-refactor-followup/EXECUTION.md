# Refactor follow-up execution — edition 3

Status: completed and verified 2026-12-14; see ACCEPTANCE.md. MOVES.tsv is the exact existing-source transformation map. Earlier proposal snapshots remain under superseded/.

## F1 — exact mapping and naming review

Resolve program-wide ProgramOwners and ProgramStop into daemon/application_services/{owners,shutdown}.py. Keep Sessions in session_management/sessions.py, with an explicit SessionProgram protocol in session_management/program_dependencies.py describing the five inputs it reads (responders, ollama_probe, background_work, applications, one_shot_runs). No session import of daemon, including type-only imports. BackgroundWork remains session-owned because its tasks/runs and end cleanups are indexed by session. Retain all constructor and shutdown behavior.

Split run_report into run_specification.py (RunSpec, first_message), report.py (_OUTCOMES, Git checks, write_report) and topology_fragment.py (compose_run). Extract driver own_record into session_records/current_record.py. Move runtime setup and budget from bus.py to turn_execution/runtime_setup.py; merge SESSION_EXTERNAL into events.py. Preserve run-table and one-shot Runtime arguments separately from the persistent factory.

Nested module declarations/imports and resource lookups were inspected. Remaining nested names describe their local functions: record views are offline projections, language view is language data assembly, prompt producer modules actually yield event payloads, and model-driver discovery modules select/probe responders. No invented Bus implementation. Other file destinations are MOVES.tsv. New packages need empty initializers; no old forwarding modules.

## F2 — atomic source and caller migration

Move all listed sources and resources; perform the specified symbol splits. Rewrite active imports, module strings, monkeypatches, resource addresses, build configuration, checking baselines and live documentation. Preserve historical process/planning, archived sprint/validation records and append-only blackboards. Enumerate original active callers in CALLERS.tsv before mutation. Preserve resource bytes. Update canonical home registry before source changes.

Migration is one atomic integration card because imports span the same graph: no intermediate commit with broken imports. Do not alter business decisions, registration order, persistence formats, event identifiers, resource precedence or public Substrate APIs. Existing imports of module objects must retain their local binding names. No relaxed quality thresholds: relocate existing baseline findings and remove stale findings; investigate any new finding.

## F3 — acceptance and close

Compare all original tracked sources against target paths, account for new packages and split symbols, check every resource hash, verify retired source/cache homes gone, import every moved module independently, run ruff/mypy/import-linter and standard hooks, full Python suite excluding live-model tests, npm build, hidden source and freshly packaged model smoke. Preserve the ended-session save and verified build-report behavioral tests. Failures must be fixed, not attributed away as preexisting. Capture outputs in runs/session-organization/implementation and commit a concise acceptance report here. Existing signal vocabulary unchanged: source inspection and test results are evidence, not fabricated runtime signal emissions. Observation contract: real hidden app accepts a prompt, completes a model turn and exposes the topology graph; packaged app imports bundled code/resources without missing modules. No product install or release.
