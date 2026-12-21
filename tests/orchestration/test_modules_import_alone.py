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
    "backend",
    "command_line",
    "signals_gen",
]
_EXPECTED = {
    "topologies": {
        "topologies",
        "topologies.session",
        "topologies.session.build_and_review_runs",
        "topologies.session.build_and_review_runs.build",
        "topologies.session.build_and_review_runs.report",
        "topologies.session.build_and_review_runs.review",
        "topologies.session.build_and_review_runs.run_specification",
        "topologies.session.build_and_review_runs.run_table",
        "topologies.session.build_and_review_runs.run_tool",
        "topologies.session.build_and_review_runs.start",
        "topologies.session.build_and_review_runs.report_topology",
        "topologies.session.child_session_delegation",
        "topologies.session.child_session_delegation.child_session",
        "topologies.session.child_session_delegation.delegate_tool",
        "topologies.session.events",
        "topologies.session.language_analysis",
        "topologies.session.language_analysis.child_process",
        "topologies.session.language_analysis.exceptions",
        "topologies.session.language_analysis.lines",
        "topologies.session.language_analysis.producer",
        "topologies.session.language_analysis.settings",
        "topologies.session.language_analysis.text_measurement",
        "topologies.session.language_analysis.text_measurement.catalog",
        "topologies.session.language_analysis.text_measurement.catalog.form",
        "topologies.session.language_analysis.text_measurement.catalog.lexicon",
        "topologies.session.language_analysis.text_measurement.catalog.measure",
        "topologies.session.language_analysis.text_measurement.catalog.relation",
        "topologies.session.language_analysis.text_measurement.drift",
        "topologies.session.language_analysis.text_measurement.lexicon",
        "topologies.session.language_analysis.text_measurement.measures",
        "topologies.session.language_analysis.text_measurement.profile",
        "topologies.session.language_analysis.text_measurement.relation",
        "topologies.session.language_analysis.text_measurement.text",
        "topologies.session.language_analysis.view",
        "topologies.session.language_analysis.views_cache",
        "topologies.session.model_drivers",
        "topologies.session.model_drivers.cli_catalog",
        "topologies.session.model_drivers.cli_versions",
        "topologies.session.model_drivers.context_window",
        "topologies.session.model_drivers.driver",
        "topologies.session.model_drivers.mcp_channel",
        "topologies.session.model_drivers.model_class",
        "topologies.session.model_drivers.ollama_probe",
        "topologies.session.model_drivers.responders",
        "topologies.session.model_drivers.response_execution",
        "topologies.session.model_drivers.roster",
        "topologies.session.predicates",
        "topologies.session.producers",
        "topologies.session.producers.lifecycle",
        "topologies.session.producers.model_step",
        "topologies.session.producers.registrations",
        "topologies.session.prompt_assembly",
        "topologies.session.prompt_assembly.baseline",
        "topologies.session.prompt_assembly.continued_session",
        "topologies.session.prompt_assembly.fragments",
        "topologies.session.prompt_assembly.guidance_bundles",
        "topologies.session.prompt_assembly.guidance_bundles.bundles",
        "topologies.session.prompt_assembly.guidance_bundles.exceptions",
        "topologies.session.prompt_assembly.guidance_bundles.guidance_level",
        "topologies.session.prompt_assembly.guidance_bundles.template",
        "topologies.session.prompt_assembly.history_window",
        "topologies.session.prompt_assembly.interrupt_fragment",
        "topologies.session.prompt_assembly.model_prompt",
        "topologies.session.prompt_assembly.model_skills",
        "topologies.session.prompt_assembly.model_skills.skills",
        "topologies.session.prompt_assembly.notices",
        "topologies.session.prompt_assembly.resource_names",
        "topologies.session.prompt_assembly.roles",
        "topologies.session.prompt_assembly.session_prompt_producer",
        "topologies.session.session_inputs",
        "topologies.session.session_inputs.append",
        "topologies.session.session_inputs.attachments",
        "topologies.session.session_inputs.cancel_wait",
        "topologies.session.session_inputs.input_producer",
        "topologies.session.session_inputs.interrupt",
        "topologies.session.session_management",
        "topologies.session.session_management.background_work",
        "topologies.session.session_management.ending",
        "topologies.session.session_management.program_dependencies",
        "topologies.session.session_management.removal",
        "topologies.session.session_management.session_catalog",
        "topologies.session.session_management.session_catalog.catalog",
        "topologies.session.session_management.session_catalog.end_callbacks",
        "topologies.session.session_management.session_catalog.exceptions",
        "topologies.session.session_management.session_catalog.manifest",
        "topologies.session.session_management.session_catalog.manifest_edits",
        "topologies.session.session_management.session_catalog.manifest_file",
        "topologies.session.session_management.session_catalog.name_index",
        "topologies.session.session_management.session_catalog.record_status",
        "topologies.session.session_management.session_catalog.status_buckets",
        "topologies.session.session_management.session_creation",
        "topologies.session.session_management.session_creation.claude_code_transcript",
        "topologies.session.session_management.session_creation.from_manifest",
        "topologies.session.session_management.sessions",
        "topologies.session.session_management.state_folders",
        "topologies.session.session_records",
        "topologies.session.session_records.catalog",
        "topologies.session.session_records.context_slice",
        "topologies.session.session_records.current_record",
        "topologies.session.session_records.damage",
        "topologies.session.session_records.handoff_measure",
        "topologies.session.session_records.record_tail",
        "topologies.session.session_records.run_lineage",
        "topologies.session.session_records.run_lineage.parent_links",
        "topologies.session.session_records.run_lineage.run_record",
        "topologies.session.session_records.run_lineage.run_sequence",
        "topologies.session.session_records.session_record",
        "topologies.session.session_records.views",
        "topologies.session.session_tools",
        "topologies.session.session_tools.assembly",
        "topologies.session.session_tools.listings",
        "topologies.session.session_tools.run_topology",
        "topologies.session.session_vocabulary",
        "topologies.session.session_vocabulary.controls",
        "topologies.session.session_vocabulary.kinds",
        "topologies.session.session_vocabulary.prompt_sources",
        "topologies.session.exceptions",
        "topologies.session.termination",
        "topologies.session.configuration",
        "topologies.session.topology",
        "topologies.session.triggers",
        "topologies.session.triggers.ending_message",
        "topologies.session.triggers.factories",
        "topologies.session.triggers.inputs",
        "topologies.session.turn_execution",
        "topologies.session.turn_execution.dispatcher",
        "topologies.session.turn_execution.exceptions",
        "topologies.session.turn_execution.handles",
        "topologies.session.turn_execution.queue",
        "topologies.session.turn_execution.runtime_setup",
        "topologies.session.turn_execution.threads",
        "topologies.session.views",
        "topologies.session.views.projections",
        "topologies.session.views.turn_state",
        "topologies.session.workspace_access",
        "topologies.session.workspace_access.exceptions",
        "topologies.session.workspace_access.folder",
        "topologies.session.workspace_access.git_rules",
        "topologies.session.workspace_access.recent_workspaces",
    },
    "backend.applications": {
        "backend.applications",
        "backend.applications.builders",
        "backend.applications.catalog",
        "backend.applications.exceptions",
        "backend.applications.one_shot_runs",
        "backend.applications.pair_coding",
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
    ("package", "floor"),
    [
        ("topologies", 60),
        ("backend/applications", 1),
        ("backend", 25),
        ("command_line", 8),
    ],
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
