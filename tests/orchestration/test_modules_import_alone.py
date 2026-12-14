# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""Every module of the program imports on its own, so no lucky order hides an import cycle."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
_PROGRAM = [
    "topologies",
    "launch",
    "daemon",
    "command_line",
    "substrate_boundary",
    "signals_gen",
]
_EXPECTED = {
    "topologies": {
        "topologies",
        "topologies.session",
        "topologies.session.background_work",
        "topologies.session.bundles",
        "topologies.session.bundles.bundles",
        "topologies.session.bundles.guidance_level",
        "topologies.session.bundles.template",
        "topologies.session.bus",
        "topologies.session.config",
        "topologies.session.definition",
        "topologies.session.delegation",
        "topologies.session.delegation.child_session",
        "topologies.session.delegation.delegate_tool",
        "topologies.session.driver_stream",
        "topologies.session.drivers",
        "topologies.session.drivers.cli_catalog",
        "topologies.session.drivers.cli_versions",
        "topologies.session.drivers.context_window",
        "topologies.session.drivers.model_class",
        "topologies.session.drivers.ollama_probe",
        "topologies.session.drivers.responders",
        "topologies.session.drivers.roster",
        "topologies.session.ending_message",
        "topologies.session.events",
        "topologies.session.inputs",
        "topologies.session.inputs.append",
        "topologies.session.inputs.attachments",
        "topologies.session.inputs.cancel_wait",
        "topologies.session.inputs.interrupt",
        "topologies.session.language",
        "topologies.session.language.analysis",
        "topologies.session.language.analysis.catalog",
        "topologies.session.language.analysis.catalog.form",
        "topologies.session.language.analysis.catalog.lexicon",
        "topologies.session.language.analysis.catalog.measure",
        "topologies.session.language.analysis.catalog.relation",
        "topologies.session.language.analysis.drift",
        "topologies.session.language.analysis.lexicon",
        "topologies.session.language.analysis.measures",
        "topologies.session.language.analysis.profile",
        "topologies.session.language.analysis.relation",
        "topologies.session.language.analysis.text",
        "topologies.session.language.child_process",
        "topologies.session.language.lines",
        "topologies.session.language.producer",
        "topologies.session.language.settings",
        "topologies.session.language.view",
        "topologies.session.language.views_cache",
        "topologies.session.lifecycle",
        "topologies.session.mcp_channel",
        "topologies.session.model_step",
        "topologies.session.names",
        "topologies.session.opening",
        "topologies.session.opening.claude_code_transcript",
        "topologies.session.opening.from_manifest",
        "topologies.session.opening.run_starters",
        "topologies.session.opening.tool_set",
        "topologies.session.predicates",
        "topologies.session.producers",
        "topologies.session.prompts",
        "topologies.session.prompts.baseline",
        "topologies.session.prompts.continued_session",
        "topologies.session.prompts.fragments",
        "topologies.session.prompts.history_window",
        "topologies.session.prompts.interrupt_fragment",
        "topologies.session.prompts.model_prompt",
        "topologies.session.prompts.notices",
        "topologies.session.prompts.roles",
        "topologies.session.prompts.session_prompt_producer",
        "topologies.session.records",
        "topologies.session.records.catalog",
        "topologies.session.records.context_slice",
        "topologies.session.records.damage",
        "topologies.session.records.handoff_measure",
        "topologies.session.records.record_tail",
        "topologies.session.records.session_record",
        "topologies.session.records.views",
        "topologies.session.registry",
        "topologies.session.registry.catalog",
        "topologies.session.registry.end_callbacks",
        "topologies.session.registry.manifest",
        "topologies.session.registry.manifest_edits",
        "topologies.session.registry.manifest_file",
        "topologies.session.registry.name_index",
        "topologies.session.registry.record_status",
        "topologies.session.registry.status_buckets",
        "topologies.session.run_report",
        "topologies.session.runs",
        "topologies.session.runs.parent_links",
        "topologies.session.runs.run_record",
        "topologies.session.runs.run_sequence",
        "topologies.session.service",
        "topologies.session.session_ending",
        "topologies.session.session_removal",
        "topologies.session.session_runs",
        "topologies.session.session_runs.build",
        "topologies.session.session_runs.review",
        "topologies.session.session_runs.run_table",
        "topologies.session.session_runs.run_tool",
        "topologies.session.skills",
        "topologies.session.state_folders",
        "topologies.session.stopping",
        "topologies.session.termination",
        "topologies.session.tools",
        "topologies.session.tools.listings",
        "topologies.session.tools.run_topology",
        "topologies.session.trigger_inputs",
        "topologies.session.triggers",
        "topologies.session.turn_state",
        "topologies.session.turns",
        "topologies.session.turns.dispatcher",
        "topologies.session.turns.handles",
        "topologies.session.turns.queue",
        "topologies.session.turns.threads",
        "topologies.session.views",
        "topologies.session.vocabulary",
        "topologies.session.vocabulary.controls",
        "topologies.session.vocabulary.kinds",
        "topologies.session.vocabulary.prompt_sources",
        "topologies.session.vocabulary.refusals",
        "topologies.session.workspace",
        "topologies.session.workspace.folder",
        "topologies.session.workspace.git_rules",
        "topologies.session.workspace.recent_workspaces",
    },
    "launch": {
        "launch",
        "launch.builders",
        "launch.catalog",
        "launch.one_shot_runs",
        "launch.pair_coding",
    },
}

_IMPORT_EACH = """
import importlib, json, sys
failures = {}
for name in json.loads(sys.argv[1]):
    for loaded in [m for m in sys.modules if m.split(".")[0] in json.loads(sys.argv[2])]:
        del sys.modules[loaded]
    try:
        importlib.import_module(name)
    except ImportError as error:
        failures[name] = str(error)
print(json.dumps(failures))
"""


@pytest.mark.parametrize(
    ("package", "floor"), [("topologies", 60), ("launch", 1), ("daemon", 25), ("command_line", 8)]
)
def test_every_module_imports_alone(package: str, floor: int) -> None:
    paths = sorted((ROOT / package).rglob("*.py"))
    names = [
        ".".join(path.relative_to(ROOT).with_suffix("").parts).removesuffix(".__init__")
        for path in paths
    ]
    assert len(names) >= floor
    if package in _EXPECTED:
        assert set(names) == _EXPECTED[package]
    done = subprocess.run(
        [sys.executable, "-c", _IMPORT_EACH, json.dumps(names), json.dumps(_PROGRAM)],
        cwd=ROOT,
        capture_output=True,
        text=True,
        timeout=120,
    )
    assert done.returncode == 0, done.stderr
    assert json.loads(done.stdout.splitlines()[-1]) == {}
