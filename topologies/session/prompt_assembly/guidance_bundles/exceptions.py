# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Copyright (C) 2026 Peter Laffey
"""The errors of a guidance bundle, and of the template a bundle is made from."""

from __future__ import annotations


class BundleError(Exception):
    pass


class BundleNotFoundError(BundleError):
    pass


class BundleShapeError(BundleError):
    pass


class BundleCycleError(BundleError):
    pass


class BundleChainTooDeepError(BundleError):
    pass


class TemplateError(Exception):
    pass
