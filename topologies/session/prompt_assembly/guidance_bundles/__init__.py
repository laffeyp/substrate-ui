# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The guidance a session is given: the bundles, the levels that name them, and their templates."""

from topologies.session.prompt_assembly.guidance_bundles.bundles import (
    LEGACY_BUNDLE_NAMES,
    Bundle,
    bundles_index,
    load_bundle,
    resolve_extends,
)
from topologies.session.prompt_assembly.guidance_bundles.exceptions import (
    BundleChainTooDeepError,
    BundleCycleError,
    BundleError,
    BundleNotFoundError,
    BundleShapeError,
    TemplateError,
)
from topologies.session.prompt_assembly.guidance_bundles.guidance_level import (
    LEVEL_BUNDLES,
    GuidanceLevel,
    guidance_bundle,
)
from topologies.session.prompt_assembly.guidance_bundles.template import (
    parse_template_header,
    render,
)

__all__ = [
    "LEGACY_BUNDLE_NAMES",
    "LEVEL_BUNDLES",
    "Bundle",
    "BundleChainTooDeepError",
    "BundleCycleError",
    "BundleError",
    "BundleNotFoundError",
    "BundleShapeError",
    "GuidanceLevel",
    "TemplateError",
    "bundles_index",
    "guidance_bundle",
    "load_bundle",
    "parse_template_header",
    "render",
    "resolve_extends",
]
