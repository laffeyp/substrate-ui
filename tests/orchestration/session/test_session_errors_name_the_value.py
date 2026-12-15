# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
from pathlib import Path

import topologies.session as orchestration
from substrate.testing_support.exception_repr_sites import sites_writing_a_repr


def test_no_session_record_site_writes_a_repr() -> None:
    offenders = sites_writing_a_repr(
        ["prompt_assembly/session_prompt_producer.py", "prompt_assembly/model_skills/skills.py"],
        Path(orchestration.__file__).resolve().parent,
    )
    assert not offenders, offenders
