---
id: AUDIT-FULL
status: active
epic: E7
owner: supervisor
---
# Independent full audit and corrections

Prerequisite: R3-071, reopened by Architect. Exact current pair is refactor-staging. Original AGENTS.md applies; bounded builders receive only AGENTS plus their assigned correction card.

Correct two omitted R3-010 tool ledger paths; remove only empty retired directories. Move context.py to trigger/context.py and trigger.py to trigger/definition.py; add trigger/__init__.py preserving public Trigger/Ctx/policy imports with deferred exports to avoid the predicate -> context cycle. Update imports and graph contracts, never duplicate definitions. Preserve implementations and root exports; add import-order/runtime-alias regression to existing typed topology tests. Event, Bus and Route remain independent primitive files. Other related helpers already have their runtime, record, producer, view, topology or support homes.

Complete provenance stamp at .venv/substrate-install.json, retaining origin/stale guards; correct CI reinstall/locked flags and active instructions/canonical registry. Correct source docstrings naming retired owners; preserve observable error strings and fixtures. Exact affected files are the AUDIT-FULL rows of SPRINT-SCOPE.tsv. Installer/test use a bounded builder; supervisor owns cross-file references/docs/ledger. No runtime redesign or unrelated regrouping.

Artifact contract: complete target set, no retired source files or empty retired source directories, unchanged retain bytes, all symbol/resource obligations inspected, exact provenance, correct current docs. Signal contract: locked vocabularies and existing signal behavior preserved. Observation: actual installed public/session probes and affected tests; hidden-only mounted checks if behavior changes. Record raw failures and limitations, do not infer runtime completion from static evidence. Rubber Duck checks all findings against actual source and receipts before closure. No merge, push, installed-app replacement or live-app interruption.

Grouping follow-through: scripts/baselines/names.json carries the existing five Trigger and one Ctx allowances to trigger/definition.py and trigger/context.py without changing counts. No string-load exemptions: the facade defers ordinary imports in __getattr__.
